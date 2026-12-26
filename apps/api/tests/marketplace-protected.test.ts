import { beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { execSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(fileURLToPath(import.meta.url));
process.env.DATABASE_URL = "file:./marketplace-protected.db";
process.env.JWT_SECRET = "test-secret";
process.env.DEMO_MEMBERSHIP = "true";
process.env.STRIPE_SECRET_KEY = "";
process.env.EMAIL_PROVIDER = "console";
process.env.NODE_ENV = "test";
process.env.RATE_LIMIT_DISABLED = "true";

const { createApp } = await import("../src/app.ts");
const { prisma } = await import("../src/db.ts");

const app = createApp();
const TINY_PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

async function signup(email: string, name: string) {
  const res = await request(app).post("/api/auth/signup").send({
    email,
    password: "password123",
    name,
    city: "Austin",
    country: "US",
    postalCode: "78704",
    agreedToTerms: true,
  });
  expect(res.status).toBe(201);
  return res.body as { token: string; user: { id: string } };
}

async function activate(token: string) {
  const res = await request(app).post("/api/membership/pay").set("Authorization", `Bearer ${token}`).send({ type: "card" });
  expect(res.status).toBe(200);
}

async function addCard(token: string) {
  const res = await request(app).post("/api/payments/methods/demo").set("Authorization", `Bearer ${token}`).send({ type: "card" });
  expect(res.status).toBe(201);
}

async function enablePayouts(token: string) {
  const res = await request(app).post("/api/payments/payouts/demo").set("Authorization", `Bearer ${token}`).send({ bankNickname: "Demo" });
  expect(res.status).toBe(200);
}

async function publishListing(token: string, extra: Record<string, unknown> = {}) {
  const draft = await request(app)
    .post("/api/marketplace/listings")
    .set("Authorization", `Bearer ${token}`)
    .send({
      title: "Protected camera kit",
      description: "Mirrorless camera with two lenses. Ships or pickup.",
      priceCents: 22000,
      category: "Electronics",
      condition: "good",
      fulfillment: "both",
      country: "US",
      state: "TX",
      county: "Travis",
      city: "Austin",
      ...extra,
    });
  expect(draft.status).toBe(201);
  const listingId = draft.body.listing.id as string;
  for (let i = 0; i < 3; i += 1) {
    const uploaded = await request(app)
      .post(`/api/marketplace/listings/${listingId}/photos`)
      .set("Authorization", `Bearer ${token}`)
      .send({ photo: TINY_PNG });
    expect(uploaded.status).toBe(201);
  }
  const published = await request(app)
    .post(`/api/marketplace/listings/${listingId}/publish`)
    .set("Authorization", `Bearer ${token}`);
  expect(published.status).toBe(200);
  return published.body.listing as { id: string };
}

describe("Marketplace Bunny Protection and account deletion", () => {
  beforeAll(async () => {
    execSync("npx prisma db push --skip-generate --accept-data-loss", {
      cwd: path.resolve(root, ".."),
      env: { ...process.env, DATABASE_URL: "file:./marketplace-protected.db" },
      stdio: "pipe",
    });
  });

  it("holds escrow on protected purchase and does not transfer before buyer sign-off", async () => {
    const seller = await signup("protect-seller-escrow@example.com", "Escrow Seller");
    const buyer = await signup("protect-buyer-escrow@example.com", "Escrow Buyer");
    await activate(buyer.token);
    await activate(seller.token);
    await addCard(buyer.token);
    await enablePayouts(seller.token);
    const listing = await publishListing(seller.token);

    const bought = await request(app)
      .post(`/api/marketplace/listings/${listing.id}/buy-protected`)
      .set("Authorization", `Bearer ${buyer.token}`)
      .send({ fulfillment: "shipping" });
    expect(bought.status).toBe(201);
    expect(bought.body.order.payment.status).toBe("held_in_escrow");
    expect(bought.body.order.payment.bunnyFeeCents).toBe(0);
    expect(bought.body.order.status).toBe("funded");

    const payment = await prisma.marketplacePayment.findUnique({ where: { orderId: bought.body.order.id } });
    expect(payment?.status).toBe("held_in_escrow");
    expect(payment?.releasedAt).toBeNull();
    expect(payment?.stripeTransferId).toBeNull();
  });

  it("ships, confirms delivery, and releases payout only after buyer sign-off", async () => {
    const seller = await signup("protect-seller-ship@example.com", "Ship Seller");
    const buyer = await signup("protect-buyer-ship@example.com", "Ship Buyer");
    const stranger = await signup("protect-stranger-ship@example.com", "Ship Stranger");
    await activate(buyer.token);
    await activate(seller.token);
    await addCard(buyer.token);
    await enablePayouts(seller.token);
    const listing = await publishListing(seller.token, { title: "Shipped lens kit" });

    const bought = await request(app)
      .post(`/api/marketplace/listings/${listing.id}/buy-protected`)
      .set("Authorization", `Bearer ${buyer.token}`)
      .send({ fulfillment: "shipping" });
    const orderId = bought.body.order.id as string;

    const strangerView = await request(app)
      .get(`/api/marketplace/orders/${orderId}`)
      .set("Authorization", `Bearer ${stranger.token}`);
    expect(strangerView.status).toBe(403);

    const shipped = await request(app)
      .post(`/api/marketplace/orders/${orderId}/ship`)
      .set("Authorization", `Bearer ${seller.token}`)
      .send({ trackingNumber: "1Z999AA10123456784", carrier: "UPS" });
    expect(shipped.status).toBe(200);
    expect(shipped.body.order.status).toBe("shipped");

    const delivered = await request(app)
      .post(`/api/marketplace/orders/${orderId}/delivered`)
      .set("Authorization", `Bearer ${buyer.token}`);
    expect(delivered.status).toBe(200);
    expect(delivered.body.order.status).toBe("awaiting_signoff");
    expect(delivered.body.order.payment.status).toBe("held_in_escrow");

    const sellerSignOff = await request(app)
      .post(`/api/marketplace/orders/${orderId}/sign-off`)
      .set("Authorization", `Bearer ${seller.token}`)
      .send({ confirmed: true });
    expect(sellerSignOff.status).toBe(403);

    const signed = await request(app)
      .post(`/api/marketplace/orders/${orderId}/sign-off`)
      .set("Authorization", `Bearer ${buyer.token}`)
      .send({ confirmed: true });
    expect(signed.status).toBe(200);
    expect(signed.body.order.status).toBe("completed");
    expect(signed.body.order.payment.status).toBe("released");
  });

  it("rejects an invalid protected handoff PIN and accepts a valid PIN", async () => {
    const seller = await signup("protect-seller-pin@example.com", "Protect PIN Seller");
    const buyer = await signup("protect-buyer-pin@example.com", "Protect PIN Buyer");
    await activate(buyer.token);
    await activate(seller.token);
    await addCard(buyer.token);
    await enablePayouts(seller.token);
    const listing = await publishListing(seller.token, { title: "Pickup protected lamp", fulfillment: "pickup" });

    const bought = await request(app)
      .post(`/api/marketplace/listings/${listing.id}/buy-protected`)
      .set("Authorization", `Bearer ${buyer.token}`)
      .send({ fulfillment: "pickup" });
    expect(bought.body.order.handoffPin).toMatch(/^\d{4}$/);
    const orderId = bought.body.order.id as string;
    const pin = bought.body.order.handoffPin as string;

    const wrong = await request(app)
      .post(`/api/marketplace/orders/${orderId}/handoff`)
      .set("Authorization", `Bearer ${seller.token}`)
      .send({ pin: pin === "0000" ? "9999" : "0000" });
    expect(wrong.status).toBe(400);

    const verified = await request(app)
      .post(`/api/marketplace/orders/${orderId}/handoff`)
      .set("Authorization", `Bearer ${seller.token}`)
      .send({ pin });
    expect(verified.status).toBe(200);
    expect(verified.body.order.status).toBe("awaiting_signoff");
    expect(verified.body.order.payment.status).toBe("held_in_escrow");
  });

  it("freezes payout on dispute and lets admin refund or release", async () => {
    const seller = await signup("protect-seller-dispute@example.com", "Dispute Seller");
    const buyer = await signup("protect-buyer-dispute@example.com", "Dispute Buyer");
    const admin = await signup("protect-admin-dispute@example.com", "Dispute Admin");
    await prisma.user.update({ where: { id: admin.user.id }, data: { isAdmin: true } });
    await activate(buyer.token);
    await activate(seller.token);
    await addCard(buyer.token);
    await enablePayouts(seller.token);
    const listing = await publishListing(seller.token, { title: "Disputed headphones" });

    const bought = await request(app)
      .post(`/api/marketplace/listings/${listing.id}/buy-protected`)
      .set("Authorization", `Bearer ${buyer.token}`)
      .send({ fulfillment: "shipping" });
    const orderId = bought.body.order.id as string;

    const dispute = await request(app)
      .post(`/api/marketplace/orders/${orderId}/dispute`)
      .set("Authorization", `Bearer ${buyer.token}`)
      .send({ reason: "suspected_scam", details: "The listing asked me to pay outside Bunny." });
    expect(dispute.status).toBe(200);
    expect(dispute.body.order.status).toBe("disputed");
    expect(dispute.body.order.payment.status).toBe("disputed");

    const blockedRelease = await request(app)
      .post(`/api/marketplace/orders/${orderId}/sign-off`)
      .set("Authorization", `Bearer ${buyer.token}`)
      .send({ confirmed: true });
    expect(blockedRelease.status).toBe(400);

    const heldPhotos = await prisma.marketplaceListingPhoto.findMany({ where: { listingId: listing.id } });
    expect(heldPhotos.every((photo) => photo.legalHold)).toBe(true);

    const queue = await request(app)
      .get("/api/admin/marketplace/disputes")
      .set("Authorization", `Bearer ${admin.token}`);
    const open = queue.body.disputes.find((item: { orderId: string }) => item.orderId === orderId);
    expect(open).toBeTruthy();

    const refunded = await request(app)
      .post(`/api/admin/marketplace/disputes/${open.id}/resolve`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ action: "full_refund", resolutionNote: "Refund buyer" });
    expect(refunded.status).toBe(200);

    const listing2 = await publishListing(seller.token, { title: "Release dispute item" });
    const bought2 = await request(app)
      .post(`/api/marketplace/listings/${listing2.id}/buy-protected`)
      .set("Authorization", `Bearer ${buyer.token}`)
      .send({ fulfillment: "shipping" });
    await request(app)
      .post(`/api/marketplace/orders/${bought2.body.order.id}/dispute`)
      .set("Authorization", `Bearer ${seller.token}`)
      .send({ reason: "other", details: "Buyer confirmed the wrong item arrived." });
    const queue2 = await request(app)
      .get("/api/admin/marketplace/disputes")
      .set("Authorization", `Bearer ${admin.token}`);
    const open2 = queue2.body.disputes.find((item: { orderId: string; status: string }) => item.orderId === bought2.body.order.id && item.status === "open");
    const released = await request(app)
      .post(`/api/admin/marketplace/disputes/${open2.id}/resolve`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ action: "release" });
    expect(released.status).toBe(200);
    const paid = await prisma.marketplacePayment.findUnique({ where: { orderId: bought2.body.order.id } });
    expect(paid?.status).toBe("released");
  });

  it("holds seller payout until Connect payouts are enabled, then releases automatically", async () => {
    const seller = await signup("protect-seller-held@example.com", "Held Seller");
    const buyer = await signup("protect-buyer-held@example.com", "Held Buyer");
    await activate(buyer.token);
    await activate(seller.token);
    await addCard(buyer.token);
    const listing = await publishListing(seller.token, { title: "Held payout radio" });

    const bought = await request(app)
      .post(`/api/marketplace/listings/${listing.id}/buy-protected`)
      .set("Authorization", `Bearer ${buyer.token}`)
      .send({ fulfillment: "shipping" });
    const orderId = bought.body.order.id as string;
    await request(app)
      .post(`/api/marketplace/orders/${orderId}/ship`)
      .set("Authorization", `Bearer ${seller.token}`)
      .send({ trackingNumber: "9400111899223344556677", carrier: "USPS" });
    await request(app)
      .post(`/api/marketplace/orders/${orderId}/delivered`)
      .set("Authorization", `Bearer ${buyer.token}`);
    const signed = await request(app)
      .post(`/api/marketplace/orders/${orderId}/sign-off`)
      .set("Authorization", `Bearer ${buyer.token}`)
      .send({ confirmed: true });
    expect(signed.status).toBe(200);
    expect(signed.body.order.payment.status).toBe("held");

    await enablePayouts(seller.token);
    const payment = await prisma.marketplacePayment.findUnique({ where: { orderId } });
    expect(payment?.status).toBe("released");
  });

  it("blocks account deletion while payments or payouts are pending, then allows it after resolution", async () => {
    const seller = await signup("protect-seller-delete@example.com", "Delete Seller");
    const buyer = await signup("protect-buyer-delete@example.com", "Delete Buyer");
    await activate(buyer.token);
    await activate(seller.token);
    await addCard(buyer.token);
    await enablePayouts(seller.token);
    const listing = await publishListing(seller.token, { title: "Delete-block speaker" });

    const bought = await request(app)
      .post(`/api/marketplace/listings/${listing.id}/buy-protected`)
      .set("Authorization", `Bearer ${buyer.token}`)
      .send({ fulfillment: "shipping" });
    expect(bought.status).toBe(201);

    const buyerBlocked = await request(app)
      .delete("/api/auth/account")
      .set("Authorization", `Bearer ${buyer.token}`)
      .send({ confirmed: true });
    expect(buyerBlocked.status).toBe(409);
    expect(buyerBlocked.body.error).toMatch(/pending to send or receive|payment dispute/i);

    const sellerBlocked = await request(app)
      .delete("/api/auth/account")
      .set("Authorization", `Bearer ${seller.token}`)
      .send({ confirmed: true });
    expect(sellerBlocked.status).toBe(409);

    await request(app)
      .post(`/api/marketplace/orders/${bought.body.order.id}/cancel`)
      .set("Authorization", `Bearer ${buyer.token}`);

    const buyerDeleted = await request(app)
      .delete("/api/auth/account")
      .set("Authorization", `Bearer ${buyer.token}`)
      .send({ confirmed: true });
    expect(buyerDeleted.status).toBe(200);
  });
});

import { beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { execSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  MARKETPLACE_PROHIBITED_ITEM_MESSAGE,
  MARKETPLACE_SCAM_BLOCKED_MESSAGE,
  findMarketplaceScam,
} from "@bunny/shared";

const root = path.dirname(fileURLToPath(import.meta.url));
process.env.DATABASE_URL = "file:./marketplace-safety.db";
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

async function publishListing(token: string, extra: Record<string, unknown> = {}) {
  const draft = await request(app)
    .post("/api/marketplace/listings")
    .set("Authorization", `Bearer ${token}`)
    .send({
      title: "Oak dining table",
      description: "Solid oak table with six chairs. Pickup in Austin.",
      priceCents: 18000,
      negotiable: true,
      category: "Furniture",
      condition: "good",
      fulfillment: "pickup",
      country: "US",
      state: "TX",
      county: "Travis",
      city: "Austin",
      sellerNote: "Porch pickup after 5pm.",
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
  return published.body.listing as { id: string; photos: Array<{ id: string }> };
}

describe("Marketplace in-person safety", () => {
  beforeAll(async () => {
    execSync("npx prisma db push --skip-generate --accept-data-loss", {
      cwd: path.resolve(root, ".."),
      env: { ...process.env, DATABASE_URL: "file:./marketplace-safety.db" },
      stdio: "pipe",
    });
  });

  it("blocks scam, prepayment, deposit, gift-card, crypto, and wire phrasing in listings and messages", async () => {
    expect(findMarketplaceScam("Please send a deposit to hold the item").blocked).toBe(true);
    expect(findMarketplaceScam("Pay with a gift card before we meet").blocked).toBe(true);
    expect(findMarketplaceScam("Send bitcoin or a wire transfer").blocked).toBe(true);
    expect(findMarketplaceScam("CashApp me first").blocked).toBe(true);

    const seller = await signup("safety-seller-filter@example.com", "Safety Seller");
    const buyer = await signup("safety-buyer-filter@example.com", "Safety Buyer");
    await activate(buyer.token);

    const depositListing = await request(app)
      .post("/api/marketplace/listings")
      .set("Authorization", `Bearer ${seller.token}`)
      .send({
        title: "Lamp with deposit",
        description: "Send a deposit first to hold this lamp.",
        priceCents: 4000,
        category: "Home & Garden",
        condition: "good",
        fulfillment: "pickup",
        city: "Austin",
      });
    expect(depositListing.status).toBe(400);
    expect(depositListing.body.error).toBe(MARKETPLACE_SCAM_BLOCKED_MESSAGE);
    expect(depositListing.body.code).toBe("MARKETPLACE_SCAM_BLOCKED");

    const counterfeit = await request(app)
      .post("/api/marketplace/listings")
      .set("Authorization", `Bearer ${seller.token}`)
      .send({
        title: "Counterfeit designer bag",
        description: "Looks just like the real brand.",
        priceCents: 4000,
        category: "Clothing & Shoes",
        condition: "good",
        fulfillment: "pickup",
        city: "Austin",
      });
    expect(counterfeit.status).toBe(400);
    expect(counterfeit.body.error).toBe(MARKETPLACE_PROHIBITED_ITEM_MESSAGE);

    const listing = await publishListing(seller.token, { title: "Safe oak table" });
    const scamMessage = await request(app)
      .post(`/api/marketplace/listings/${listing.id}/messages`)
      .set("Authorization", `Bearer ${buyer.token}`)
      .send({ body: "I can Venmo a deposit before pickup." });
    expect(scamMessage.status).toBe(400);
    expect(scamMessage.body.error).toBe(MARKETPLACE_SCAM_BLOCKED_MESSAGE);
  });

  it("verifies the 4-digit in-person handoff PIN and rejects wrong PINs and unauthorized users", async () => {
    const seller = await signup("safety-seller-pin@example.com", "PIN Seller");
    const buyer = await signup("safety-buyer-pin@example.com", "PIN Buyer");
    const stranger = await signup("safety-stranger-pin@example.com", "PIN Stranger");
    await activate(buyer.token);
    await activate(seller.token);
    await activate(stranger.token);
    const listing = await publishListing(seller.token, { title: "PIN verified lamp" });

    const reserved = await request(app)
      .post(`/api/marketplace/listings/${listing.id}/reserve`)
      .set("Authorization", `Bearer ${buyer.token}`);
    expect(reserved.status).toBe(201);
    expect(reserved.body.meetup.handoffPin).toMatch(/^\d{4}$/);
    const meetupId = reserved.body.meetup.id as string;
    const pin = reserved.body.meetup.handoffPin as string;

    const sellerView = await request(app)
      .get(`/api/marketplace/listings/${listing.id}`)
      .set("Authorization", `Bearer ${seller.token}`);
    expect(sellerView.body.listing.meetup.handoffPin).toBeNull();

    const strangerView = await request(app)
      .get(`/api/marketplace/meetups/${meetupId}`)
      .set("Authorization", `Bearer ${stranger.token}`);
    expect(strangerView.status).toBe(403);

    const buyerHandoff = await request(app)
      .post(`/api/marketplace/meetups/${meetupId}/handoff`)
      .set("Authorization", `Bearer ${buyer.token}`)
      .send({ pin });
    expect(buyerHandoff.status).toBe(403);

    const wrongPin = await request(app)
      .post(`/api/marketplace/meetups/${meetupId}/handoff`)
      .set("Authorization", `Bearer ${seller.token}`)
      .send({ pin: pin === "0000" ? "9999" : "0000" });
    expect(wrongPin.status).toBe(400);

    const verified = await request(app)
      .post(`/api/marketplace/meetups/${meetupId}/handoff`)
      .set("Authorization", `Bearer ${seller.token}`)
      .send({ pin });
    expect(verified.status).toBe(200);
    expect(verified.body.meetup.status).toBe("completed");

    const sold = await request(app).get(`/api/marketplace/listings/${listing.id}`);
    expect(sold.body.listing.status).toBe("sold");
    expect(sold.body.listing.seller.verifiedHandoffCount).toBe(1);
  });

  it("places listing photos on legal hold after a scam report and blocks seller photo deletion", async () => {
    const seller = await signup("safety-seller-hold@example.com", "Hold Seller");
    const buyer = await signup("safety-buyer-hold@example.com", "Hold Buyer");
    const listing = await publishListing(seller.token, { title: "Hold evidence chair" });
    const photoId = listing.photos[0]!.id;

    const report = await request(app)
      .post(`/api/marketplace/listings/${listing.id}/report`)
      .set("Authorization", `Bearer ${buyer.token}`)
      .send({ reason: "asked_for_prepayment", details: "Seller asked for a deposit before meeting." });
    expect(report.status).toBe(201);

    const held = await prisma.marketplaceListingPhoto.findMany({ where: { listingId: listing.id } });
    expect(held.every((photo) => photo.legalHold)).toBe(true);

    const blockedDelete = await request(app)
      .delete(`/api/marketplace/listings/${listing.id}/photos/${photoId}`)
      .set("Authorization", `Bearer ${seller.token}`);
    expect(blockedDelete.status).toBe(403);
    expect(blockedDelete.body.code).toBe("PHOTO_LEGAL_HOLD");
  });

  it("lets an admin review and action Marketplace scam reports", async () => {
    const seller = await signup("safety-seller-admin@example.com", "Admin Report Seller");
    const buyer = await signup("safety-buyer-admin@example.com", "Admin Report Buyer");
    const admin = await signup("safety-admin@example.com", "Safety Admin");
    await prisma.user.update({ where: { id: admin.user.id }, data: { isAdmin: true } });
    const listing = await publishListing(seller.token, { title: "Reported scooter" });

    const report = await request(app)
      .post(`/api/marketplace/listings/${listing.id}/report`)
      .set("Authorization", `Bearer ${buyer.token}`)
      .send({ reason: "suspected_scam", details: "Asked me to pay with gift cards." });
    expect(report.status).toBe(201);

    const queue = await request(app)
      .get("/api/admin/marketplace/reports?status=open")
      .set("Authorization", `Bearer ${admin.token}`);
    expect(queue.status).toBe(200);
    const queued = queue.body.reports.find((item: { listing: { id: string } }) => item.listing.id === listing.id);
    expect(queued).toBeTruthy();
    expect(queued.legalHold).toBe(true);
    expect(queued.reason).toBe("suspected_scam");

    const resolved = await request(app)
      .post(`/api/admin/marketplace/reports/${queued.id}/resolve`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ action: "remove_listing" });
    expect(resolved.status).toBe(200);
    expect(resolved.body.report.status).toBe("resolved");

    const removed = await prisma.marketplaceListing.findUnique({ where: { id: listing.id } });
    expect(removed?.status).toBe("removed");
  });
});

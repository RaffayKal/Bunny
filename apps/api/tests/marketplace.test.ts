import { beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { execSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  MARKETPLACE_CONTENT_BLOCKED_MESSAGE,
  MARKETPLACE_PHOTOS_REQUIRED_MESSAGE,
  findAdvertisingSpam,
  findContactInfo,
  marketplaceContentError,
  marketplacePhotoCounter,
} from "@bunny/shared";

const root = path.dirname(fileURLToPath(import.meta.url));
process.env.DATABASE_URL = "file:./test.db";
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

async function createDraft(token: string, extra: Record<string, unknown> = {}) {
  return request(app)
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
}

async function addPhotos(token: string, listingId: string, count: number) {
  for (let i = 0; i < count; i += 1) {
    const uploaded = await request(app)
      .post(`/api/marketplace/listings/${listingId}/photos`)
      .set("Authorization", `Bearer ${token}`)
      .send({ photo: TINY_PNG });
    expect(uploaded.status).toBe(201);
  }
}

describe("Bunny Buy & Sell Marketplace", () => {
  beforeAll(async () => {
    execSync("npx prisma db push --skip-generate --accept-data-loss", {
      cwd: path.resolve(root, ".."),
      env: { ...process.env, DATABASE_URL: "file:./test.db" },
      stdio: "pipe",
    });
  });

  it("requires at least 3 photos to publish and blocks dropping an active listing below 3 photos", async () => {
    expect(marketplacePhotoCounter(1)).toBe("At least 3 photos required · 1/3 uploaded");
    const seller = await signup("market-seller@example.com", "Market Seller");
    const draft = await createDraft(seller.token);
    expect(draft.status).toBe(201);
    const listingId = draft.body.listing.id as string;

    const none = await request(app).post(`/api/marketplace/listings/${listingId}/publish`).set("Authorization", `Bearer ${seller.token}`);
    expect(none.status).toBe(400);
    expect(none.body.error).toBe(MARKETPLACE_PHOTOS_REQUIRED_MESSAGE);

    await addPhotos(seller.token, listingId, 2);
    const two = await request(app).post(`/api/marketplace/listings/${listingId}/publish`).set("Authorization", `Bearer ${seller.token}`);
    expect(two.status).toBe(400);
    expect(two.body.code).toBe("PHOTOS_REQUIRED");

    await addPhotos(seller.token, listingId, 1);
    const published = await request(app).post(`/api/marketplace/listings/${listingId}/publish`).set("Authorization", `Bearer ${seller.token}`);
    expect(published.status).toBe(200);
    expect(published.body.listing.status).toBe("active");
    expect(published.body.listing.photos).toHaveLength(3);

    const photoId = published.body.listing.photos[0].id as string;
    const blockedDelete = await request(app)
      .delete(`/api/marketplace/listings/${listingId}/photos/${photoId}`)
      .set("Authorization", `Bearer ${seller.token}`);
    expect(blockedDelete.status).toBe(400);
    expect(blockedDelete.body.code).toBe("PHOTOS_REQUIRED");

    await addPhotos(seller.token, listingId, 1);
    const allowedDelete = await request(app)
      .delete(`/api/marketplace/listings/${listingId}/photos/${photoId}`)
      .set("Authorization", `Bearer ${seller.token}`);
    expect(allowedDelete.status).toBe(200);
    expect(allowedDelete.body.listing.photos).toHaveLength(3);
  });

  it("lets anyone browse for free and requires membership to message or make offers", async () => {
    const seller = await signup("market-browse-seller@example.com", "Browse Seller");
    const buyer = await signup("market-browse-buyer@example.com", "Browse Buyer");
    const draft = await createDraft(seller.token, { title: "Vintage camera kit" });
    await addPhotos(seller.token, draft.body.listing.id, 3);
    await request(app).post(`/api/marketplace/listings/${draft.body.listing.id}/publish`).set("Authorization", `Bearer ${seller.token}`);

    const browse = await request(app).get("/api/marketplace/listings?q=camera&city=Austin");
    expect(browse.status).toBe(200);
    expect(browse.body.listings.some((item: { title: string }) => item.title === "Vintage camera kit")).toBe(true);

    const blockedOffer = await request(app)
      .post(`/api/marketplace/listings/${draft.body.listing.id}/offers`)
      .set("Authorization", `Bearer ${buyer.token}`)
      .send({ amountCents: 15000, message: "Would you take this offer?" });
    expect(blockedOffer.status).toBe(402);
    expect(blockedOffer.body.code).toBe("MEMBERSHIP_REQUIRED");

    const blockedMessage = await request(app)
      .post(`/api/marketplace/listings/${draft.body.listing.id}/messages`)
      .set("Authorization", `Bearer ${buyer.token}`)
      .send({ body: "Is this still available?" });
    expect(blockedMessage.status).toBe(402);
    expect(blockedMessage.body.code).toBe("MEMBERSHIP_REQUIRED");

    await activate(buyer.token);
    const offer = await request(app)
      .post(`/api/marketplace/listings/${draft.body.listing.id}/offers`)
      .set("Authorization", `Bearer ${buyer.token}`)
      .send({ amountCents: 15000, message: "Would you take this offer?" });
    expect(offer.status).toBe(201);
  });

  it("rejects marketplace offers with a zero, negative, or non-numeric amount", async () => {
    const seller = await signup("market-zero-offer-seller@example.com", "Zero Offer Seller");
    const buyer = await signup("market-zero-offer-buyer@example.com", "Zero Offer Buyer");
    await activate(buyer.token);
    const draft = await createDraft(seller.token, { title: "Zero offer lamp" });
    await addPhotos(seller.token, draft.body.listing.id, 3);
    await request(app).post(`/api/marketplace/listings/${draft.body.listing.id}/publish`).set("Authorization", `Bearer ${seller.token}`);

    for (const body of [{ amountCents: 0 }, { amountCents: -100 }, { amountCents: "nope" }, { amount: 0 }, { amount: "free" }, {}]) {
      const rejected = await request(app)
        .post(`/api/marketplace/listings/${draft.body.listing.id}/offers`)
        .set("Authorization", `Bearer ${buyer.token}`)
        .send({ ...body, message: "Would you take this offer?" });
      expect(rejected.status).toBe(400);
      expect(rejected.body.error).toMatch(/offer amount must be/i);
    }

    const accepted = await request(app)
      .post(`/api/marketplace/listings/${draft.body.listing.id}/offers`)
      .set("Authorization", `Bearer ${buyer.token}`)
      .send({ amountCents: 12000, message: "Would you take this offer?" });
    expect(accepted.status).toBe(201);
    expect(accepted.body.offer.amountCents).toBe(12000);
  });

  it("blocks advertising, promo codes, store plugs, and off-platform contact info in listings, notes, offers, and bios", async () => {
    expect(findAdvertisingSpam("Use code SAVE20 at checkout").blocked).toBe(true);
    expect(findAdvertisingSpam("promo code BUNNY").blocked).toBe(true);
    expect(findAdvertisingSpam("Visit my website for more").blocked).toBe(true);
    expect(findAdvertisingSpam("Check out my store").blocked).toBe(true);
    expect(findAdvertisingSpam("link in bio").blocked).toBe(true);
    expect(findAdvertisingSpam("Subscribe to my channel").blocked).toBe(true);
    expect(findAdvertisingSpam("Follow my page").blocked).toBe(true);
    expect(findContactInfo("TikTok @sellerplug").blocked).toBe(true);
    expect(findContactInfo("OnlyFans and Linktree").blocked).toBe(true);
    expect(findContactInfo("Discord me").blocked).toBe(true);
    expect(marketplaceContentError("Solid oak table in good condition")).toBe("");
    expect(marketplaceContentError("Use code SAVE20")).toBe(MARKETPLACE_CONTENT_BLOCKED_MESSAGE);

    const seller = await signup("market-ads-seller@example.com", "Ads Seller");
    const buyer = await signup("market-ads-buyer@example.com", "Ads Buyer");
    await activate(buyer.token);

    const promoTitle = await createDraft(seller.token, { title: "Sofa use code SAVE20" });
    expect(promoTitle.status).toBe(400);
    expect(promoTitle.body.error).toBe(MARKETPLACE_CONTENT_BLOCKED_MESSAGE);
    expect(promoTitle.body.code).toBe("MARKETPLACE_CONTENT_BLOCKED");

    const website = await createDraft(seller.token, { description: "Great couch. Visit my website for the catalog." });
    expect(website.status).toBe(400);
    expect(website.body.error).toMatch(/Advertising, external links, and off-platform contact info are not allowed/);

    const pickup = await createDraft(seller.token, { sellerNote: "Pickup only. Check out my shop for more items." });
    expect(pickup.status).toBe(400);

    const handle = await createDraft(seller.token, { description: "Message me on Instagram @sofaqueen" });
    expect(handle.status).toBe(400);

    const bio = await request(app)
      .patch("/api/users/me")
      .set("Authorization", `Bearer ${seller.token}`)
      .send({ bio: "Follow my page and use referral link for 10% off." });
    expect(bio.status).toBe(400);
    expect(bio.body.error).toMatch(/promotional spam|Advertising, external links, and off-platform contact info are not allowed/);

    const clean = await createDraft(seller.token, { title: "Clean patio set" });
    expect(clean.status).toBe(201);
    await addPhotos(seller.token, clean.body.listing.id, 3);
    await request(app).post(`/api/marketplace/listings/${clean.body.listing.id}/publish`).set("Authorization", `Bearer ${seller.token}`);

    const offer = await request(app)
      .post(`/api/marketplace/listings/${clean.body.listing.id}/offers`)
      .set("Authorization", `Bearer ${buyer.token}`)
      .send({ amountCents: 9000, message: "Use promo code DEAL and text 512-555-0199" });
    expect(offer.status).toBe(400);
    expect(offer.body.error).toBe(MARKETPLACE_CONTENT_BLOCKED_MESSAGE);
  });
});

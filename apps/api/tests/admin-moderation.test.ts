import { beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { execSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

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
const { enableDatingForTests } = await import("./helpers.ts");

const app = createApp();
const TINY_PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const RUN = `${Date.now()}`;

async function signup(email: string, name: string) {
  const res = await request(app).post("/api/auth/signup").send({
    email: email.replace("@", `-${RUN}@`),
    password: "password123",
    name,
    city: "Austin",
    country: "US",
    postalCode: "78704",
    agreedToTerms: true,
  });
  expect(res.status).toBe(201);
  await request(app)
    .post("/api/dating/age-verify")
    .set("Authorization", `Bearer ${res.body.token}`)
    .send({ dateOfBirth: "1994-06-15", confirm18: true });
  return res.body as { token: string; user: { id: string } };
}

async function activate(token: string) {
  const res = await request(app).post("/api/membership/pay").set("Authorization", `Bearer ${token}`).send({ type: "card" });
  expect(res.status).toBe(200);
}

async function makeAdmin(userId: string) {
  await prisma.user.update({ where: { id: userId }, data: { isAdmin: true } });
}

async function createDatingProfile(token: string, city = "Austin") {
  const saved = await request(app)
    .put("/api/dating/me")
    .set("Authorization", `Bearer ${token}`)
    .send({
      bio: "Looking for a strictly non-sexual coffee meetup and easy conversation.",
      age: 29,
      interests: ["Coffee"],
      intentTags: ["Coffee / Casual Date"],
      lookingFor: "Casual dating meetups",
      gender: "woman",
      interestedIn: ["man", "woman", "non_binary"],
      promptQuestion: "A perfect Sunday looks like",
      promptAnswer: "Coffee and a walk.",
      country: "US",
      city,
      county: "Travis County",
    });
  expect(saved.status).toBe(200);
  const photo = await request(app)
    .post("/api/dating/me/photos")
    .set("Authorization", `Bearer ${token}`)
    .send({ photos: [TINY_PNG], sfwConfirmed: true });
  expect(photo.status).toBe(201);
  return saved.body.profile as { id: string; userId: string; photos: Array<{ id: string }> };
}

async function publishListing(token: string, title: string) {
  const draft = await request(app)
    .post("/api/marketplace/listings")
    .set("Authorization", `Bearer ${token}`)
    .send({
      title,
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
    });
  expect(draft.status).toBe(201);
  for (let i = 0; i < 3; i += 1) {
    const uploaded = await request(app)
      .post(`/api/marketplace/listings/${draft.body.listing.id}/photos`)
      .set("Authorization", `Bearer ${token}`)
      .send({ photo: TINY_PNG });
    expect(uploaded.status).toBe(201);
  }
  const published = await request(app)
    .post(`/api/marketplace/listings/${draft.body.listing.id}/publish`)
    .set("Authorization", `Bearer ${token}`);
  expect(published.status).toBe(200);
  return published.body.listing as { id: string; photos: Array<{ id: string }> };
}

describe("Admin Dating and Marketplace moderation", () => {
  beforeAll(async () => {
    execSync("npx prisma db push --skip-generate --accept-data-loss", {
      cwd: path.resolve(root, ".."),
      env: { ...process.env, DATABASE_URL: "file:./test.db" },
      stdio: "pipe",
    });
    await enableDatingForTests();
  });

  it("gates Dating and Marketplace admin routes and returns live overview metrics", async () => {
    const member = await signup("admin-mod-member@example.com", "Mod Member");
    const owner = await signup("admin-mod-owner@example.com", "Mod Owner");
    await makeAdmin(owner.user.id);
    const dater = await signup("admin-mod-dater@example.com", "Mod Dater");
    const other = await signup("admin-mod-other@example.com", "Mod Other");
    await createDatingProfile(dater.token);
    await createDatingProfile(other.token);
    const firstLike = await request(app).post(`/api/dating/${other.user.id}/interested`).set("Authorization", `Bearer ${dater.token}`).send({});
    expect(firstLike.status).toBe(200);
    const secondLike = await request(app).post(`/api/dating/${dater.user.id}/interested`).set("Authorization", `Bearer ${other.token}`).send({});
    expect(secondLike.status).toBe(200);
    expect(secondLike.body.matched).toBe(true);
    await request(app)
      .post(`/api/dating/${other.user.id}/report`)
      .set("Authorization", `Bearer ${dater.token}`)
      .send({ reason: "safety", details: "Profile needs a review.", block: false });

    const seller = await signup("admin-mod-seller@example.com", "Mod Seller");
    const buyer = await signup("admin-mod-buyer@example.com", "Mod Buyer");
    await activate(buyer.token);
    const listing = await publishListing(seller.token, "Admin oak table");
    await request(app)
      .post(`/api/marketplace/listings/${listing.id}/offers`)
      .set("Authorization", `Bearer ${buyer.token}`)
      .send({ amountCents: 15000, message: "Would you take this offer?" });
    await request(app)
      .post(`/api/marketplace/listings/${listing.id}/report`)
      .set("Authorization", `Bearer ${buyer.token}`)
      .send({ reason: "misleading", details: "Photos do not match the description." });

    const unauthenticated = await request(app).get("/api/admin/dating/profiles");
    expect(unauthenticated.status).toBe(401);
    const forbidden = await request(app).get("/api/admin/marketplace/listings").set("Authorization", `Bearer ${member.token}`);
    expect(forbidden.status).toBe(403);

    const overview = await request(app).get("/api/admin/overview").set("Authorization", `Bearer ${owner.token}`);
    expect(overview.status).toBe(200);
    expect(overview.body.totals.dating.totalProfiles).toBeGreaterThanOrEqual(2);
    expect(overview.body.totals.dating.activeProfiles).toBeGreaterThanOrEqual(2);
    expect(overview.body.totals.dating.openReports).toBeGreaterThanOrEqual(1);
    expect(overview.body.totals.dating.mutualMatches).toBeGreaterThanOrEqual(1);
    expect(overview.body.totals.marketplace.activeListings).toBeGreaterThanOrEqual(1);
    expect(overview.body.totals.marketplace.totalOffers).toBeGreaterThanOrEqual(1);
    expect(overview.body.totals.marketplace.openReports).toBeGreaterThanOrEqual(1);
  });

  it("lets the owner hide, unhide, remove photos, suspend, and resolve Dating reports", async () => {
    const owner = await signup("admin-dating-owner@example.com", "Dating Owner");
    await makeAdmin(owner.user.id);
    const reporter = await signup("admin-dating-reporter@example.com", "Dating Reporter");
    const reported = await signup("admin-dating-reported@example.com", "Dating Reported");
    const profile = await createDatingProfile(reported.token);
    await request(app)
      .post(`/api/dating/${reported.user.id}/report`)
      .set("Authorization", `Bearer ${reporter.token}`)
      .send({ reason: "spam", details: "Promotional Dating profile." });

    const listed = await request(app)
      .get("/api/admin/dating/profiles?q=Dating%20Reported&city=Austin&county=Travis&active=true&minPhotos=1")
      .set("Authorization", `Bearer ${owner.token}`);
    expect(listed.status).toBe(200);
    expect(listed.body.profiles.some((item: { id: string }) => item.id === profile.id)).toBe(true);

    const hidden = await request(app)
      .post(`/api/admin/dating/profiles/${profile.id}/hide`)
      .set("Authorization", `Bearer ${owner.token}`);
    expect(hidden.status).toBe(200);
    expect(hidden.body.profile.active).toBe(false);

    const browseHidden = await request(app).get("/api/dating?city=Austin").set("Authorization", `Bearer ${reporter.token}`);
    expect(browseHidden.body.profiles.some((item: { userId: string }) => item.userId === reported.user.id)).toBe(false);

    const unhidden = await request(app)
      .post(`/api/admin/dating/profiles/${profile.id}/unhide`)
      .set("Authorization", `Bearer ${owner.token}`);
    expect(unhidden.body.profile.active).toBe(true);

    const photoId = unhidden.body.profile.photos[0].id as string;
    const removedPhoto = await request(app)
      .delete(`/api/admin/dating/photos/${photoId}`)
      .set("Authorization", `Bearer ${owner.token}`);
    expect(removedPhoto.status).toBe(200);
    expect(removedPhoto.body.profile.photoCount).toBe(0);

    const reports = await request(app)
      .get("/api/admin/dating/reports?status=open")
      .set("Authorization", `Bearer ${owner.token}`);
    expect(reports.status).toBe(200);
    const report = reports.body.reports.find((item: { reported: { id: string } }) => item.reported.id === reported.user.id);
    expect(report).toBeTruthy();
    expect(report.reporter.name).toBe("Dating Reporter");
    expect(report.reason).toBe("spam");

    const resolved = await request(app)
      .post(`/api/admin/dating/reports/${report.id}/resolve`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ action: "hide_profile" });
    expect(resolved.status).toBe(200);
    expect(resolved.body.report.status).toBe("resolved");

    const hiddenAfterReport = await request(app)
      .get(`/api/admin/dating/profiles?q=Dating%20Reported`)
      .set("Authorization", `Bearer ${owner.token}`);
    expect(hiddenAfterReport.body.profiles[0].active).toBe(false);

    const suspended = await request(app)
      .post(`/api/admin/dating/profiles/${profile.id}/suspend`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ reason: "Dating policy review" });
    expect(suspended.status).toBe(200);
    expect(suspended.body.profile.suspended).toBe(true);

    const audit = await request(app).get("/api/admin/audit?pageSize=50").set("Authorization", `Bearer ${owner.token}`);
    expect(audit.body.logs.some((log: { action: string }) => log.action === "hide_dating_profile")).toBe(true);
    expect(audit.body.logs.some((log: { action: string }) => log.action === "remove_dating_photo")).toBe(true);
    expect(audit.body.logs.some((log: { action: string }) => log.action === "suspend_user")).toBe(true);
    expect(audit.body.logs.some((log: { action: string }) => log.action === "dating_report_hide_profile")).toBe(true);
  });

  it("lets the owner remove, restore, mark sold, suspend sellers, and resolve Marketplace reports", async () => {
    const owner = await signup("admin-market-owner@example.com", "Market Owner");
    await makeAdmin(owner.user.id);
    const seller = await signup("admin-market-seller@example.com", "Market Seller");
    const buyer = await signup("admin-market-buyer@example.com", "Market Buyer");
    const listing = await publishListing(seller.token, "Admin restore table");
    await request(app)
      .post(`/api/marketplace/listings/${listing.id}/report`)
      .set("Authorization", `Bearer ${buyer.token}`)
      .send({ reason: "scam", details: "Seller asked to pay off Bunny." });

    const listed = await request(app)
      .get("/api/admin/marketplace/listings?q=Admin%20restore&category=Furniture&city=Austin&county=Travis&status=active&minPrice=100&maxPrice=200&minPhotos=3")
      .set("Authorization", `Bearer ${owner.token}`);
    expect(listed.status).toBe(200);
    expect(listed.body.listings.some((item: { id: string }) => item.id === listing.id)).toBe(true);

    const removed = await request(app)
      .post(`/api/admin/marketplace/listings/${listing.id}/remove`)
      .set("Authorization", `Bearer ${owner.token}`);
    expect(removed.status).toBe(200);
    expect(removed.body.listing.status).toBe("removed");

    const publicView = await request(app).get(`/api/marketplace/listings/${listing.id}`);
    expect(publicView.status).toBe(404);

    const sellerEdit = await request(app)
      .patch(`/api/marketplace/listings/${listing.id}`)
      .set("Authorization", `Bearer ${seller.token}`)
      .send({ status: "active" });
    expect(sellerEdit.status).toBe(403);

    const restored = await request(app)
      .post(`/api/admin/marketplace/listings/${listing.id}/restore`)
      .set("Authorization", `Bearer ${owner.token}`);
    expect(restored.status).toBe(200);
    expect(restored.body.listing.status).toBe("active");

    const sold = await request(app)
      .post(`/api/admin/marketplace/listings/${listing.id}/sold`)
      .set("Authorization", `Bearer ${owner.token}`);
    expect(sold.body.listing.status).toBe("sold");

    const reports = await request(app)
      .get("/api/admin/marketplace/reports?status=open")
      .set("Authorization", `Bearer ${owner.token}`);
    const report = reports.body.reports.find((item: { listing: { id: string } }) => item.listing.id === listing.id);
    expect(report.reporter.name).toBe("Market Buyer");
    expect(report.seller.name).toBe("Market Seller");

    const dismissed = await request(app)
      .post(`/api/admin/marketplace/reports/${report.id}/resolve`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ action: "dismiss" });
    expect(dismissed.body.report.status).toBe("dismissed");

    const secondListing = await publishListing(seller.token, "Admin suspend seller lamp");
    await request(app)
      .post(`/api/marketplace/listings/${secondListing.id}/report`)
      .set("Authorization", `Bearer ${buyer.token}`)
      .send({ reason: "prohibited_item", details: "Listing looks prohibited." });
    const openReports = await request(app)
      .get("/api/admin/marketplace/reports?status=open")
      .set("Authorization", `Bearer ${owner.token}`);
    const secondReport = openReports.body.reports.find((item: { listing: { id: string } }) => item.listing.id === secondListing.id);
    const suspended = await request(app)
      .post(`/api/admin/marketplace/reports/${secondReport.id}/resolve`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ action: "suspend_seller" });
    expect(suspended.status).toBe(200);
    expect(suspended.body.report.status).toBe("resolved");
    expect(suspended.body.report.seller.suspended).toBe(true);

    const audit = await request(app).get("/api/admin/audit?pageSize=50").set("Authorization", `Bearer ${owner.token}`);
    expect(audit.body.logs.some((log: { action: string }) => log.action === "remove_marketplace_listing")).toBe(true);
    expect(audit.body.logs.some((log: { action: string }) => log.action === "restore_marketplace_listing")).toBe(true);
    expect(audit.body.logs.some((log: { action: string }) => log.action === "mark_marketplace_listing_sold")).toBe(true);
    expect(audit.body.logs.some((log: { action: string }) => log.action === "marketplace_report_suspend_seller")).toBe(true);
  });

  it("lets the owner delete a Dating profile, ban a user, and dismiss a Dating report", async () => {
    const owner = await signup("admin-dating-ban-owner@example.com", "Ban Owner");
    await makeAdmin(owner.user.id);
    const reporter = await signup("admin-dating-ban-reporter@example.com", "Ban Reporter");
    const banned = await signup("admin-dating-ban-target@example.com", "Ban Target");
    const dismissedUser = await signup("admin-dating-dismiss-target@example.com", "Dismiss Target");
    const bannedProfile = await createDatingProfile(banned.token);
    const dismissedProfile = await createDatingProfile(dismissedUser.token);

    await request(app)
      .post(`/api/dating/${banned.user.id}/report`)
      .set("Authorization", `Bearer ${reporter.token}`)
      .send({ reason: "safety", details: "Needs an owner review." });
    await request(app)
      .post(`/api/dating/${dismissedUser.user.id}/report`)
      .set("Authorization", `Bearer ${reporter.token}`)
      .send({ reason: "other", details: "Looked fine after review." });

    const reports = await request(app).get("/api/admin/dating/reports?status=open").set("Authorization", `Bearer ${owner.token}`);
    const dismissReport = reports.body.reports.find((item: { reported: { id: string } }) => item.reported.id === dismissedUser.user.id);
    const dismissed = await request(app)
      .post(`/api/admin/dating/reports/${dismissReport.id}/resolve`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ action: "dismiss" });
    expect(dismissed.body.report.status).toBe("dismissed");

    const ban = await request(app)
      .post(`/api/admin/dating/profiles/${bannedProfile.id}/ban`)
      .set("Authorization", `Bearer ${owner.token}`);
    expect(ban.status).toBe(200);
    expect(ban.body.profile.suspended).toBe(true);
    expect(ban.body.profile.active).toBe(false);

    const deleted = await request(app)
      .delete(`/api/admin/dating/profiles/${dismissedProfile.id}`)
      .set("Authorization", `Bearer ${owner.token}`);
    expect(deleted.status).toBe(200);

    const remaining = await request(app)
      .get("/api/admin/dating/profiles?q=Dismiss%20Target")
      .set("Authorization", `Bearer ${owner.token}`);
    expect(remaining.body.profiles).toHaveLength(0);

    const audit = await request(app).get("/api/admin/audit?pageSize=50").set("Authorization", `Bearer ${owner.token}`);
    expect(audit.body.logs.some((log: { action: string }) => log.action === "ban_user")).toBe(true);
    expect(audit.body.logs.some((log: { action: string }) => log.action === "delete_dating_profile")).toBe(true);
    expect(audit.body.logs.some((log: { action: string }) => log.action === "dating_report_dismiss")).toBe(true);
  });
});

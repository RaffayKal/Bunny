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
  return res.body as { token: string; user: { id: string; email: string } };
}

async function activate(token: string) {
  const res = await request(app).post("/api/membership/pay").set("Authorization", `Bearer ${token}`).send({ type: "card" });
  expect(res.status).toBe(200);
}

async function makeAdmin(userId: string) {
  await prisma.user.update({ where: { id: userId }, data: { isAdmin: true } });
}

async function createDatingProfile(token: string) {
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
      city: "Austin",
      county: "Travis County",
    });
  expect(saved.status).toBe(200);
  const photo = await request(app)
    .post("/api/dating/me/photos")
    .set("Authorization", `Bearer ${token}`)
    .send({ photos: [TINY_PNG], sfwConfirmed: true });
  expect(photo.status).toBe(201);
  return saved.body.profile as { id: string; userId: string };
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
  return published.body.listing as { id: string };
}

describe("Admin permanent content deletion", () => {
  beforeAll(async () => {
    execSync("npx prisma db push --skip-generate --accept-data-loss", {
      cwd: path.resolve(root, ".."),
      env: { ...process.env, DATABASE_URL: "file:./test.db" },
      stdio: "pipe",
    });
    await enableDatingForTests();
  });

  it("lets an admin permanently delete a job and its offers, messages, and reviews", async () => {
    const owner = await signup("admin-job-owner@example.com", "Job Owner");
    await makeAdmin(owner.user.id);
    const hirer = await signup("admin-job-hirer@example.com", "Job Hirer");
    const helper = await signup("admin-job-helper@example.com", "Job Helper");
    await activate(hirer.token);
    await activate(helper.token);
    await request(app)
      .patch("/api/users/me/services")
      .set("Authorization", `Bearer ${helper.token}`)
      .send({
        offerServices: true,
        services: [{ category: "Handyman & Repairs", rateType: "flat", rateAmount: 40 }],
      });

    const job = await request(app)
      .post("/api/custom-requests")
      .set("Authorization", `Bearer ${hirer.token}`)
      .send({
        title: "Delete this shelf job",
        description: "Need a helper to hang a shelf in the hallway this weekend.",
        country: "US",
        city: "Austin",
        county: "Travis County",
        postalCode: "78704",
        budgetType: "flat",
        budgetAmount: 40,
      });
    expect(job.status).toBe(201);
    const jobId = job.body.request.id as string;

    const offer = await request(app)
      .post(`/api/custom-requests/${jobId}/offers`)
      .set("Authorization", `Bearer ${helper.token}`)
      .send({ message: "I can hang the shelf Saturday morning.", proposedAmount: 40 });
    expect(offer.status).toBe(201);

    const message = await request(app)
      .post(`/api/jobs/${jobId}/messages`)
      .set("Authorization", `Bearer ${hirer.token}`)
      .send({ body: "Saturday morning works for me." });
    expect(message.status).toBe(201);

    await prisma.review.create({
      data: {
        jobId,
        reviewerId: hirer.user.id,
        revieweeId: helper.user.id,
        rating: 5,
        comment: "Great work",
      },
    });

    const deleted = await request(app)
      .delete(`/api/admin/jobs/${jobId}`)
      .set("Authorization", `Bearer ${owner.token}`);
    expect(deleted.status).toBe(200);

    expect(await prisma.job.findUnique({ where: { id: jobId } })).toBeNull();
    expect(await prisma.offer.count({ where: { jobId } })).toBe(0);
    expect(await prisma.message.count({ where: { jobId } })).toBe(0);
    expect(await prisma.review.count({ where: { jobId } })).toBe(0);

    const audit = await prisma.adminAuditLog.findFirst({
      where: { actorId: owner.user.id, action: "delete_job", targetId: jobId },
    });
    expect(audit).not.toBeNull();
  });

  it("lets an admin permanently delete a Marketplace listing and related records", async () => {
    const owner = await signup("admin-listing-owner@example.com", "Listing Owner");
    await makeAdmin(owner.user.id);
    const seller = await signup("admin-listing-seller@example.com", "Listing Seller");
    const buyer = await signup("admin-listing-buyer@example.com", "Listing Buyer");
    await activate(buyer.token);
    const listing = await publishListing(seller.token, "Admin permanent oak table");
    const offer = await request(app)
      .post(`/api/marketplace/listings/${listing.id}/offers`)
      .set("Authorization", `Bearer ${buyer.token}`)
      .send({ amountCents: 15000, message: "Would you take this offer?" });
    expect(offer.status).toBe(201);
    const report = await request(app)
      .post(`/api/marketplace/listings/${listing.id}/report`)
      .set("Authorization", `Bearer ${buyer.token}`)
      .send({ reason: "misleading", details: "Photos do not match the description." });
    expect(report.status).toBe(201);

    const deleted = await request(app)
      .delete(`/api/admin/marketplace/listings/${listing.id}`)
      .set("Authorization", `Bearer ${owner.token}`);
    expect(deleted.status).toBe(200);

    expect(await prisma.marketplaceListing.findUnique({ where: { id: listing.id } })).toBeNull();
    expect(await prisma.marketplaceListingPhoto.count({ where: { listingId: listing.id } })).toBe(0);
    expect(await prisma.marketplaceOffer.count({ where: { listingId: listing.id } })).toBe(0);
    expect(await prisma.marketplaceReport.count({ where: { listingId: listing.id } })).toBe(0);
    expect(await prisma.user.findUnique({ where: { id: seller.user.id } })).not.toBeNull();
  });

  it("lets an admin delete a Dating profile without deleting the user account", async () => {
    const owner = await signup("admin-dating-delete-owner@example.com", "Dating Delete Owner");
    await makeAdmin(owner.user.id);
    const dater = await signup("admin-dating-delete-user@example.com", "Dating Delete User");
    const other = await signup("admin-dating-delete-other@example.com", "Dating Delete Other");
    const profile = await createDatingProfile(dater.token);
    await createDatingProfile(other.token);
    const like = await request(app)
      .post(`/api/dating/${other.user.id}/interested`)
      .set("Authorization", `Bearer ${dater.token}`)
      .send({});
    expect(like.status).toBe(200);
    const report = await request(app)
      .post(`/api/dating/${dater.user.id}/report`)
      .set("Authorization", `Bearer ${other.token}`)
      .send({ reason: "spam", details: "Promotional Dating profile." });
    expect([200, 201]).toContain(report.status);

    const deleted = await request(app)
      .delete(`/api/admin/dating/profiles/${profile.id}`)
      .set("Authorization", `Bearer ${owner.token}`);
    expect(deleted.status).toBe(200);

    expect(await prisma.datingProfile.findUnique({ where: { id: profile.id } })).toBeNull();
    expect(await prisma.datingPhoto.count({ where: { profileId: profile.id } })).toBe(0);
    expect(await prisma.datingAction.count({ where: { OR: [{ fromUserId: dater.user.id }, { toUserId: dater.user.id }] } })).toBe(0);
    expect(await prisma.datingReport.count({ where: { OR: [{ reporterId: dater.user.id }, { reportedId: dater.user.id }] } })).toBe(0);
    expect(await prisma.user.findUnique({ where: { id: dater.user.id } })).not.toBeNull();
  });

  it("lets an admin delete reports, reviews, offers, and messages", async () => {
    const owner = await signup("admin-item-owner@example.com", "Item Owner");
    await makeAdmin(owner.user.id);
    const hirer = await signup("admin-item-hirer@example.com", "Item Hirer");
    const helper = await signup("admin-item-helper@example.com", "Item Helper");
    const reporter = await signup("admin-item-reporter@example.com", "Item Reporter");
    await activate(hirer.token);
    await activate(helper.token);
    await request(app)
      .patch("/api/users/me/services")
      .set("Authorization", `Bearer ${helper.token}`)
      .send({
        offerServices: true,
        services: [{ category: "Handyman & Repairs", rateType: "flat", rateAmount: 40 }],
      });

    const job = await request(app)
      .post("/api/custom-requests")
      .set("Authorization", `Bearer ${hirer.token}`)
      .send({
        title: "Keep this job but delete items",
        description: "Need a helper to hang a shelf in the hallway this weekend.",
        country: "US",
        city: "Austin",
        postalCode: "78704",
        budgetType: "flat",
        budgetAmount: 40,
      });
    expect(job.status).toBe(201);
    const jobId = job.body.request.id as string;
    const offer = await request(app)
      .post(`/api/custom-requests/${jobId}/offers`)
      .set("Authorization", `Bearer ${helper.token}`)
      .send({ message: "I can hang the shelf Saturday morning.", proposedAmount: 40 });
    expect(offer.status).toBe(201);
    const message = await request(app)
      .post(`/api/jobs/${jobId}/messages`)
      .set("Authorization", `Bearer ${hirer.token}`)
      .send({ body: "Saturday morning works for me." });
    expect(message.status).toBe(201);
    const review = await prisma.review.create({
      data: {
        jobId,
        reviewerId: hirer.user.id,
        revieweeId: helper.user.id,
        rating: 4,
        comment: "Solid work",
      },
    });

    const profile = await createDatingProfile(helper.token);
    await request(app)
      .post(`/api/dating/${helper.user.id}/report`)
      .set("Authorization", `Bearer ${reporter.token}`)
      .send({ reason: "other", details: "Needs a review." });
    const datingReports = await request(app).get("/api/admin/dating/reports?status=open").set("Authorization", `Bearer ${owner.token}`);
    const datingReport = datingReports.body.reports.find((item: { reported: { id: string } }) => item.reported.id === helper.user.id);

    const listing = await publishListing(hirer.token, "Admin report lamp");
    await request(app)
      .post(`/api/marketplace/listings/${listing.id}/report`)
      .set("Authorization", `Bearer ${reporter.token}`)
      .send({ reason: "scam", details: "Seller asked to pay off Bunny." });
    const marketplaceReports = await request(app)
      .get("/api/admin/marketplace/reports?status=open")
      .set("Authorization", `Bearer ${owner.token}`);
    const marketplaceReport = marketplaceReports.body.reports.find((item: { listing: { id: string } }) => item.listing.id === listing.id);

    expect((await request(app).delete(`/api/admin/offers/${offer.body.offer.id}`).set("Authorization", `Bearer ${owner.token}`)).status).toBe(200);
    expect((await request(app).delete(`/api/admin/messages/${message.body.message.id}`).set("Authorization", `Bearer ${owner.token}`)).status).toBe(200);
    expect((await request(app).delete(`/api/admin/moderation/reviews/${review.id}`).set("Authorization", `Bearer ${owner.token}`)).status).toBe(200);
    expect((await request(app).delete(`/api/admin/dating/reports/${datingReport.id}`).set("Authorization", `Bearer ${owner.token}`)).status).toBe(200);
    expect((await request(app).delete(`/api/admin/marketplace/reports/${marketplaceReport.id}`).set("Authorization", `Bearer ${owner.token}`)).status).toBe(200);

    expect(await prisma.offer.findUnique({ where: { id: offer.body.offer.id } })).toBeNull();
    expect(await prisma.message.findUnique({ where: { id: message.body.message.id } })).toBeNull();
    expect(await prisma.review.findUnique({ where: { id: review.id } })).toBeNull();
    expect(await prisma.datingReport.findUnique({ where: { id: datingReport.id } })).toBeNull();
    expect(await prisma.marketplaceReport.findUnique({ where: { id: marketplaceReport.id } })).toBeNull();
    expect(await prisma.job.findUnique({ where: { id: jobId } })).not.toBeNull();
    expect(await prisma.datingProfile.findUnique({ where: { id: profile.id } })).not.toBeNull();
    expect(await prisma.marketplaceListing.findUnique({ where: { id: listing.id } })).not.toBeNull();
  });

  it("blocks non-admins from deleting Command Center content", async () => {
    const member = await signup("admin-content-member@example.com", "Content Member");
    const hirer = await signup("admin-content-hirer@example.com", "Content Hirer");
    const job = await request(app)
      .post("/api/custom-requests")
      .set("Authorization", `Bearer ${hirer.token}`)
      .send({
        title: "Protected job",
        description: "Need a helper to hang a shelf in the hallway this weekend.",
        country: "US",
        city: "Austin",
        postalCode: "78704",
        budgetType: "flat",
        budgetAmount: 40,
      });
    expect(job.status).toBe(201);

    const unauthenticated = await request(app).delete(`/api/admin/jobs/${job.body.request.id}`);
    expect(unauthenticated.status).toBe(401);

    const forbiddenJob = await request(app)
      .delete(`/api/admin/jobs/${job.body.request.id}`)
      .set("Authorization", `Bearer ${member.token}`);
    expect(forbiddenJob.status).toBe(403);

    const seller = await signup("admin-content-seller@example.com", "Content Seller");
    const listing = await publishListing(seller.token, "Protected listing");
    const forbiddenListing = await request(app)
      .delete(`/api/admin/marketplace/listings/${listing.id}`)
      .set("Authorization", `Bearer ${member.token}`);
    expect(forbiddenListing.status).toBe(403);

    const dater = await signup("admin-content-dater@example.com", "Content Dater");
    const profile = await createDatingProfile(dater.token);
    const forbiddenProfile = await request(app)
      .delete(`/api/admin/dating/profiles/${profile.id}`)
      .set("Authorization", `Bearer ${member.token}`);
    expect(forbiddenProfile.status).toBe(403);

    expect(await prisma.job.findUnique({ where: { id: job.body.request.id } })).not.toBeNull();
    expect(await prisma.marketplaceListing.findUnique({ where: { id: listing.id } })).not.toBeNull();
    expect(await prisma.datingProfile.findUnique({ where: { id: profile.id } })).not.toBeNull();
  });
});

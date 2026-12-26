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

describe("Admin permanent account deletion", () => {
  beforeAll(async () => {
    execSync("npx prisma db push --skip-generate --accept-data-loss", {
      cwd: path.resolve(root, ".."),
      env: { ...process.env, DATABASE_URL: "file:./test.db" },
      stdio: "pipe",
    });
    await enableDatingForTests();
  });

  it("lets an admin permanently delete a regular user and records an audit log", async () => {
    const owner = await signup("admin-delete-owner@example.com", "Delete Owner");
    await makeAdmin(owner.user.id);
    const member = await signup("admin-delete-member@example.com", "Delete Member");

    const deleted = await request(app)
      .delete(`/api/admin/users/${member.user.id}`)
      .set("Authorization", `Bearer ${owner.token}`);
    expect(deleted.status).toBe(200);
    expect(deleted.body.deleted).toBe(true);

    expect(await prisma.user.findUnique({ where: { id: member.user.id } })).toBeNull();
    const missing = await request(app)
      .get(`/api/admin/users/${member.user.id}`)
      .set("Authorization", `Bearer ${owner.token}`);
    expect(missing.status).toBe(404);

    const audit = await prisma.adminAuditLog.findFirst({
      where: { actorId: owner.user.id, action: "delete_user", targetId: member.user.id },
    });
    expect(audit).not.toBeNull();
    expect(audit?.details).toContain(member.user.email);
  });

  it("deletes a user who has related jobs, dating, marketplace, and membership records", async () => {
    const owner = await signup("admin-delete-related-owner@example.com", "Related Owner");
    await makeAdmin(owner.user.id);
    const hirer = await signup("admin-delete-hirer@example.com", "Related Hirer");
    const helper = await signup("admin-delete-helper@example.com", "Related Helper");
    const dater = await signup("admin-delete-dater@example.com", "Related Dater");
    const buyer = await signup("admin-delete-buyer@example.com", "Related Buyer");
    await activate(hirer.token);
    await activate(helper.token);
    await activate(buyer.token);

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
        title: "Hang a hallway shelf",
        description: "Need a helper to hang a shelf in the hallway this weekend.",
        country: "US",
        city: "Austin",
        county: "Travis County",
        postalCode: "78704",
        budgetType: "flat",
        budgetAmount: 40,
      });
    expect(job.status).toBe(201);

    const offer = await request(app)
      .post(`/api/custom-requests/${job.body.request.id}/offers`)
      .set("Authorization", `Bearer ${helper.token}`)
      .send({ message: "I can hang the shelf Saturday morning.", proposedAmount: 40 });
    expect(offer.status).toBe(201);

    const message = await request(app)
      .post(`/api/jobs/${job.body.request.id}/messages`)
      .set("Authorization", `Bearer ${hirer.token}`)
      .send({ body: "Saturday morning works for me." });
    expect(message.status).toBe(201);

    await createDatingProfile(hirer.token);
    await createDatingProfile(dater.token);
    const like = await request(app)
      .post(`/api/dating/${dater.user.id}/interested`)
      .set("Authorization", `Bearer ${hirer.token}`)
      .send({});
    expect(like.status).toBe(200);

    const listing = await publishListing(hirer.token, "Admin delete oak table");
    const marketplaceOffer = await request(app)
      .post(`/api/marketplace/listings/${listing.id}/offers`)
      .set("Authorization", `Bearer ${buyer.token}`)
      .send({ amountCents: 15000, message: "Would you take this offer?" });
    expect(marketplaceOffer.status).toBe(201);

    const deleted = await request(app)
      .delete(`/api/admin/users/${hirer.user.id}`)
      .set("Authorization", `Bearer ${owner.token}`);
    expect(deleted.status).toBe(200);

    expect(await prisma.user.findUnique({ where: { id: hirer.user.id } })).toBeNull();
    expect(await prisma.job.count({ where: { posterId: hirer.user.id } })).toBe(0);
    expect(await prisma.offer.count({ where: { jobId: job.body.request.id } })).toBe(0);
    expect(await prisma.message.count({ where: { senderId: hirer.user.id } })).toBe(0);
    expect(await prisma.datingProfile.count({ where: { userId: hirer.user.id } })).toBe(0);
    expect(await prisma.datingAction.count({ where: { OR: [{ fromUserId: hirer.user.id }, { toUserId: hirer.user.id }] } })).toBe(0);
    expect(await prisma.marketplaceListing.count({ where: { sellerId: hirer.user.id } })).toBe(0);
    expect(await prisma.marketplaceOffer.count({ where: { listingId: listing.id } })).toBe(0);
    expect(await prisma.membershipPayment.count({ where: { userId: hirer.user.id } })).toBe(0);
    expect(await prisma.authToken.count({ where: { userId: hirer.user.id } })).toBe(0);
    expect(await prisma.user.findUnique({ where: { id: helper.user.id } })).not.toBeNull();
  });

  it("blocks non-admins from deleting accounts", async () => {
    const member = await signup("admin-delete-forbidden@example.com", "Forbidden Member");
    const target = await signup("admin-delete-target@example.com", "Forbidden Target");

    const unauthenticated = await request(app).delete(`/api/admin/users/${target.user.id}`);
    expect(unauthenticated.status).toBe(401);

    const forbidden = await request(app)
      .delete(`/api/admin/users/${target.user.id}`)
      .set("Authorization", `Bearer ${member.token}`);
    expect(forbidden.status).toBe(403);
    expect(await prisma.user.findUnique({ where: { id: target.user.id } })).not.toBeNull();
  });

  it("blocks deleting the owner or admin account", async () => {
    const owner = await signup("admin-delete-self-owner@example.com", "Self Owner");
    await makeAdmin(owner.user.id);
    const otherAdmin = await signup("admin-delete-other-admin@example.com", "Other Admin");
    await makeAdmin(otherAdmin.user.id);

    const selfDelete = await request(app)
      .delete(`/api/admin/users/${owner.user.id}`)
      .set("Authorization", `Bearer ${owner.token}`);
    expect(selfDelete.status).toBe(400);
    expect(selfDelete.body.error).toMatch(/own owner account/i);

    const adminDelete = await request(app)
      .delete(`/api/admin/users/${otherAdmin.user.id}`)
      .set("Authorization", `Bearer ${owner.token}`);
    expect(adminDelete.status).toBe(403);
    expect(adminDelete.body.error).toMatch(/admin accounts cannot be deleted/i);

    expect(await prisma.user.findUnique({ where: { id: owner.user.id } })).not.toBeNull();
    expect(await prisma.user.findUnique({ where: { id: otherAdmin.user.id } })).not.toBeNull();
  });
});

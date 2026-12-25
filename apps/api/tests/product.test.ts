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

const app = createApp();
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
  return res.body as { token: string; user: { id: string } };
}

async function activate(token: string) {
  const res = await request(app).post("/api/membership/pay").set("Authorization", `Bearer ${token}`).send({ type: "card" });
  expect(res.status).toBe(200);
}

async function datingProfile(token: string, name: string) {
  const saved = await request(app)
    .put("/api/dating/me")
    .set("Authorization", `Bearer ${token}`)
    .send({
      bio: `${name} is looking for coffee and easy conversation.`,
      age: 28,
      interests: ["Coffee"],
      intentTags: ["Coffee / Casual Date"],
      lookingFor: "Casual dating meetups",
      promptQuestion: "A perfect Sunday looks like",
      promptAnswer: "Coffee and a walk.",
      country: "US",
      city: "Austin",
      county: "Travis County",
    });
  expect(saved.status).toBe(200);
}

describe("Bunny product upgrades", () => {
  beforeAll(async () => {
    execSync("npx prisma db push --skip-generate --accept-data-loss", {
      cwd: path.resolve(root, ".."),
      env: { ...process.env, DATABASE_URL: "file:./test.db" },
      stdio: "pipe",
    });
  });

  it("opens a private Dating chat for matches and paywalls sending", async () => {
    const alex = await signup("chat-alex@example.com", "Alex Chat");
    const riley = await signup("chat-riley@example.com", "Riley Chat");
    await datingProfile(alex.token, "Alex");
    await datingProfile(riley.token, "Riley");

    await request(app).post(`/api/dating/${riley.user.id}/interested`).set("Authorization", `Bearer ${alex.token}`).send({});
    const matched = await request(app)
      .post(`/api/dating/${alex.user.id}/interested`)
      .set("Authorization", `Bearer ${riley.token}`)
      .send({});
    expect(matched.body.matched).toBe(true);

    const opened = await request(app)
      .post(`/api/dating/${riley.user.id}/connect`)
      .set("Authorization", `Bearer ${alex.token}`);
    expect(opened.status).toBe(200);
    expect(opened.body.href).toBe(`/dating/chat/${riley.user.id}`);
    expect(opened.body.helperId).toBeUndefined();

    const view = await request(app)
      .get(`/api/dating/chats/${riley.user.id}/messages`)
      .set("Authorization", `Bearer ${alex.token}`);
    expect(view.status).toBe(200);
    expect(view.body.canMessage).toBe(false);

    const blocked = await request(app)
      .post(`/api/dating/chats/${riley.user.id}/messages`)
      .set("Authorization", `Bearer ${alex.token}`)
      .send({ body: "Coffee this weekend?" });
    expect(blocked.status).toBe(402);
    expect(blocked.body.code).toBe("MEMBERSHIP_REQUIRED");

    await activate(alex.token);
    const sent = await request(app)
      .post(`/api/dating/chats/${riley.user.id}/messages`)
      .set("Authorization", `Bearer ${alex.token}`)
      .send({ body: "Coffee this weekend?" });
    expect(sent.status).toBe(201);
    expect(sent.body.message.body).toBe("Coffee this weekend?");

    const bookings = await request(app).get("/api/jobs/mine").set("Authorization", `Bearer ${alex.token}`);
    expect(bookings.body.jobs.every((job: { category: string }) => job.category !== "Dating")).toBe(true);
  });

  it("lets someone like back a person who liked them without a Dating profile", async () => {
    const owner = await signup("likeback-owner@example.com", "Likeback Owner");
    const bare = await signup("likeback-bare@example.com", "Likeback Bare");
    await datingProfile(owner.token, "Owner");
    const liked = await request(app)
      .post(`/api/dating/${owner.user.id}/interested`)
      .set("Authorization", `Bearer ${bare.token}`)
      .send({});
    expect(liked.status).toBe(200);
    const likeBack = await request(app)
      .post(`/api/dating/${bare.user.id}/interested`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({});
    expect(likeBack.status).toBe(200);
    expect(likeBack.body.matched).toBe(true);
  });

  it("hides blocked Dating users from likes, discovery, and notifications", async () => {
    const viewer = await signup("block-viewer@example.com", "Block Viewer");
    const liker = await signup("block-liker@example.com", "Block Liker");
    await datingProfile(viewer.token, "Viewer");
    await datingProfile(liker.token, "Liker");

    const liked = await request(app)
      .post(`/api/dating/${viewer.user.id}/interested`)
      .set("Authorization", `Bearer ${liker.token}`)
      .send({ introNote: "Hello there" });
    expect(liked.status).toBe(200);

    const before = await request(app).get("/api/notifications").set("Authorization", `Bearer ${viewer.token}`);
    expect(before.body.items.some((item: { type: string }) => item.type === "dating_interest")).toBe(true);

    const blocked = await request(app)
      .post(`/api/dating/${liker.user.id}/block`)
      .set("Authorization", `Bearer ${viewer.token}`);
    expect(blocked.status).toBe(200);

    const likes = await request(app).get("/api/dating/likes").set("Authorization", `Bearer ${viewer.token}`);
    expect(likes.body.profiles.some((item: { userId: string }) => item.userId === liker.user.id)).toBe(false);

    const discovery = await request(app).get("/api/dating").set("Authorization", `Bearer ${viewer.token}`);
    expect(discovery.body.profiles.some((item: { userId: string }) => item.userId === liker.user.id)).toBe(false);

    const after = await request(app).get("/api/notifications").set("Authorization", `Bearer ${viewer.token}`);
    expect(after.body.items.some((item: { type: string; body: string }) => item.type === "dating_interest" && item.body.includes("Liker"))).toBe(false);

    const likeAgain = await request(app)
      .post(`/api/dating/${viewer.user.id}/interested`)
      .set("Authorization", `Bearer ${liker.token}`)
      .send({});
    expect(likeAgain.status).toBe(404);
  });

  it("persists notification dismissal across reloads", async () => {
    const viewer = await signup("dismiss-viewer@example.com", "Dismiss Viewer");
    const liker = await signup("dismiss-liker@example.com", "Dismiss Liker");
    await datingProfile(viewer.token, "Viewer");
    await datingProfile(liker.token, "Liker");
    await request(app)
      .post(`/api/dating/${viewer.user.id}/interested`)
      .set("Authorization", `Bearer ${liker.token}`)
      .send({});

    const listed = await request(app).get("/api/notifications").set("Authorization", `Bearer ${viewer.token}`);
    const notice = listed.body.items.find((item: { type: string }) => item.type === "dating_interest");
    expect(notice).toBeTruthy();

    const dismissed = await request(app)
      .post(`/api/notifications/${encodeURIComponent(notice.id)}/dismiss`)
      .set("Authorization", `Bearer ${viewer.token}`);
    expect(dismissed.status).toBe(200);

    const again = await request(app).get("/api/notifications").set("Authorization", `Bearer ${viewer.token}`);
    expect(again.body.items.some((item: { id: string }) => item.id === notice.id)).toBe(false);

    await request(app)
      .post(`/api/dating/${viewer.user.id}/interested`)
      .set("Authorization", `Bearer ${liker.token}`)
      .send({ introNote: "Still interested" });
    const remaining = await request(app).get("/api/notifications").set("Authorization", `Bearer ${viewer.token}`);
    const leftover = remaining.body.items.find((item: { type: string }) => item.type === "dating_interest");
    if (leftover) {
      const cleared = await request(app).post("/api/notifications/dismiss-all").set("Authorization", `Bearer ${viewer.token}`);
      expect(cleared.status).toBe(200);
      const empty = await request(app).get("/api/notifications").set("Authorization", `Bearer ${viewer.token}`);
      expect(empty.body.count).toBe(0);
    }
  });

  it("supports two-way custom requests with Offer Help posts", async () => {
    const helper = await signup("offer-helper@example.com", "Offer Helper");
    const posted = await request(app)
      .post("/api/help-offers")
      .set("Authorization", `Bearer ${helper.token}`)
      .send({
        title: "Weekend furniture assembly",
        description: "I can assemble desks, shelves, and beds around Austin.",
        category: "Handyman & Repairs",
        country: "US",
        city: "Austin",
        postalCode: "78704",
        rateType: "flat",
        rateAmount: 60,
      });
    expect(posted.status).toBe(201);
    expect(posted.body.offer.helper.id).toBe(helper.user.id);

    const listed = await request(app).get("/api/help-offers?city=Austin");
    expect(listed.status).toBe(200);
    expect(listed.body.offers.some((item: { id: string }) => item.id === posted.body.offer.id)).toBe(true);

    const settings = await request(app).get("/api/auth/me").set("Authorization", `Bearer ${helper.token}`);
    expect(settings.body.user.offerServices).toBe(true);
  });

  it("lets Account Settings turn on Offer Services so a helper can accept a job", async () => {
    const hirer = await signup("settings-hirer@example.com", "Settings Hirer");
    const helper = await signup("settings-helper@example.com", "Settings Helper");
    await activate(hirer.token);
    await activate(helper.token);
    await request(app).post("/api/payments/methods/demo").set("Authorization", `Bearer ${hirer.token}`).send({ type: "card" });
    await request(app).post("/api/payments/payouts/demo").set("Authorization", `Bearer ${helper.token}`).send({ bankNickname: "Demo" });

    const listed = await request(app)
      .patch("/api/users/me/services")
      .set("Authorization", `Bearer ${helper.token}`)
      .send({
        offerServices: true,
        services: [{ category: "Handyman & Repairs", rateType: "flat", rateAmount: 45 }],
      });
    expect(listed.status).toBe(200);

    const booked = await request(app)
      .post("/api/bookings")
      .set("Authorization", `Bearer ${hirer.token}`)
      .send({
        helperId: helper.user.id,
        category: "Handyman & Repairs",
        description: "Need a shelf mounted this weekend.",
        city: "Austin",
        postalCode: "78704",
        budgetType: "flat",
        budgetAmount: 45,
        agreedAmount: 45,
      });
    expect(booked.status).toBe(201);

    const turnedOff = await request(app)
      .patch("/api/users/me/settings")
      .set("Authorization", `Bearer ${helper.token}`)
      .send({ offerServices: false });
    expect(turnedOff.status).toBe(200);
    expect(turnedOff.body.user.offerServices).toBe(false);

    const blocked = await request(app)
      .post(`/api/jobs/${booked.body.job.id}/accept`)
      .set("Authorization", `Bearer ${helper.token}`);
    expect(blocked.status).toBe(400);
    expect(blocked.body.code).toBe("OFFER_SERVICES_REQUIRED");

    const turnedOn = await request(app)
      .patch("/api/users/me/settings")
      .set("Authorization", `Bearer ${helper.token}`)
      .send({ offerServices: true, notifyInApp: true });
    expect(turnedOn.status).toBe(200);
    expect(turnedOn.body.user.offerServices).toBe(true);

    const accepted = await request(app)
      .post(`/api/jobs/${booked.body.job.id}/accept`)
      .set("Authorization", `Bearer ${helper.token}`);
    expect(accepted.status).toBe(200);
    expect(accepted.body.job.status).toBe("hired");
  });

  it("stores advertising and partnership inquiries", async () => {
    const submitted = await request(app).post("/api/partners/inquiries").send({
      name: "Local Cafe",
      email: "hello@localcafe.example",
      company: "Local Cafe",
      inquiryType: "advertising",
      message: "We want to advertise weekend brunch to nearby Bunny members.",
    });
    expect(submitted.status).toBe(201);
    expect(submitted.body.ok).toBe(true);
    expect(submitted.body.inquiry.id).toBeTruthy();
    expect(JSON.stringify(submitted.body)).not.toMatch(/secret|token|password/i);

    const stored = await prisma.partnerInquiry.findUnique({ where: { id: submitted.body.inquiry.id } });
    expect(stored?.email).toBe("hello@localcafe.example");
  });
});

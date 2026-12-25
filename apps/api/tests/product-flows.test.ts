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
  const res = await request(app)
    .post("/api/membership/pay")
    .set("Authorization", `Bearer ${token}`)
    .send({ type: "card" });
  expect(res.status).toBe(200);
}

async function saveDating(token: string, bio: string) {
  const saved = await request(app)
    .put("/api/dating/me")
    .set("Authorization", `Bearer ${token}`)
    .send({
      bio,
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

describe("Bunny product flows", () => {
  beforeAll(async () => {
    execSync("npx prisma db push --skip-generate --accept-data-loss", {
      cwd: path.resolve(root, ".."),
      env: { ...process.env, DATABASE_URL: "file:./test.db" },
      stdio: "pipe",
    });
    await prisma.datingMessage.deleteMany();
    await prisma.datingMatch.deleteMany();
    await prisma.notificationDismissal.deleteMany();
    await prisma.partnerInquiry.deleteMany();
    await prisma.datingReport.deleteMany();
    await prisma.datingBlock.deleteMany();
    await prisma.datingAction.deleteMany();
    await prisma.datingPhoto.deleteMany();
    await prisma.datingProfile.deleteMany();
    await prisma.offer.deleteMany();
    await prisma.job.deleteMany();
    await prisma.helperService.deleteMany();
    await prisma.user.deleteMany({
      where: {
        email: {
          in: [
            "chat-alex@example.com",
            "chat-riley@example.com",
            "block-viewer@example.com",
            "block-target@example.com",
            "notify-helper@example.com",
            "notify-hirer@example.com",
            "offer-help@example.com",
            "settings-helper@example.com",
            "settings-hirer@example.com",
          ],
        },
      },
    });
  });

  it("opens a private Dating chat on match, gates sending behind membership, and never routes matches to hiring", async () => {
    const alex = await signup("chat-alex@example.com", "Chat Alex");
    const riley = await signup("chat-riley@example.com", "Chat Riley");
    await saveDating(alex.token, "Looking for a coffee meetup and easy conversation.");
    await saveDating(riley.token, "Looking for a coffee meetup and easy conversation.");

    await request(app).post(`/api/dating/${riley.user.id}/interested`).set("Authorization", `Bearer ${alex.token}`).send({});
    const matched = await request(app)
      .post(`/api/dating/${alex.user.id}/interested`)
      .set("Authorization", `Bearer ${riley.token}`)
      .send({ introNote: "Coffee this weekend?" });
    expect(matched.status).toBe(200);
    expect(matched.body.matched).toBe(true);
    expect(matched.body.chatUserId).toBe(alex.user.id);

    const likesAfterMatch = await request(app)
      .get("/api/dating/likes")
      .set("Authorization", `Bearer ${alex.token}`);
    expect(likesAfterMatch.body.profiles.some((item: { userId: string }) => item.userId === riley.user.id)).toBe(false);

    const opened = await request(app)
      .post(`/api/dating/${riley.user.id}/connect`)
      .set("Authorization", `Bearer ${alex.token}`);
    expect(opened.status).toBe(200);
    expect(opened.body.href).toBe(`/dating/chat/${riley.user.id}`);
    expect(opened.body.helperId).toBeUndefined();

    const room = await request(app)
      .get(`/api/dating/chats/${riley.user.id}`)
      .set("Authorization", `Bearer ${alex.token}`);
    expect(room.status).toBe(200);
    expect(room.body.chat.otherUser.userId).toBe(riley.user.id);
    expect(room.body.chat.canSend).toBe(false);

    const blockedSend = await request(app)
      .post(`/api/dating/chats/${riley.user.id}/messages`)
      .set("Authorization", `Bearer ${alex.token}`)
      .send({ body: "Want to grab coffee Saturday?" });
    expect(blockedSend.status).toBe(402);
    expect(blockedSend.body.code).toBe("MEMBERSHIP_REQUIRED");

    await activate(alex.token);
    const sent = await request(app)
      .post(`/api/dating/chats/${riley.user.id}/messages`)
      .set("Authorization", `Bearer ${alex.token}`)
      .send({ body: "Want to grab coffee Saturday?" });
    expect(sent.status).toBe(201);
    expect(sent.body.message.body).toBe("Want to grab coffee Saturday?");

    const bookings = await request(app).get("/api/jobs/mine").set("Authorization", `Bearer ${alex.token}`);
    expect(bookings.body.jobs.every((job: { category: string }) => job.category !== "Dating")).toBe(true);

    const datingBooking = await request(app)
      .post("/api/bookings")
      .set("Authorization", `Bearer ${alex.token}`)
      .send({
        helperId: riley.user.id,
        category: "Dating",
        description: "Coffee meetup this weekend downtown.",
        city: "Austin",
        postalCode: "78704",
      });
    expect(datingBooking.status).toBeGreaterThanOrEqual(400);
  });

  it("hides blocked Dating users from discovery, likes, and notifications", async () => {
    const viewer = await signup("block-viewer@example.com", "Block Viewer");
    const blocked = await signup("block-target@example.com", "Block Target");
    await saveDating(viewer.token, "Looking for a coffee meetup and easy conversation.");
    await saveDating(blocked.token, "Looking for a coffee meetup and easy conversation.");

    const liked = await request(app)
      .post(`/api/dating/${viewer.user.id}/interested`)
      .set("Authorization", `Bearer ${blocked.token}`)
      .send({});
    expect(liked.status).toBe(200);

    const before = await request(app).get("/api/notifications").set("Authorization", `Bearer ${viewer.token}`);
    expect(before.body.items.some((item: { type: string }) => item.type === "dating_interest")).toBe(true);

    const report = await request(app)
      .post(`/api/dating/${blocked.user.id}/block`)
      .set("Authorization", `Bearer ${viewer.token}`);
    expect(report.status).toBe(200);

    const discovery = await request(app).get("/api/dating").set("Authorization", `Bearer ${viewer.token}`);
    expect(discovery.body.profiles.some((item: { userId: string }) => item.userId === blocked.user.id)).toBe(false);

    const likes = await request(app).get("/api/dating/likes").set("Authorization", `Bearer ${viewer.token}`);
    expect(likes.body.profiles.some((item: { userId: string }) => item.userId === blocked.user.id)).toBe(false);

    const likeBlocked = await request(app)
      .post(`/api/dating/${blocked.user.id}/interested`)
      .set("Authorization", `Bearer ${viewer.token}`)
      .send({});
    expect(likeBlocked.status).toBe(404);

    const after = await request(app).get("/api/notifications").set("Authorization", `Bearer ${viewer.token}`);
    expect(after.body.items.some((item: { type: string; body: string }) => item.type === "dating_interest" && item.body.includes("Block Target"))).toBe(false);
  });

  it("persists individual and clear-all notification dismissals", async () => {
    const helper = await signup("notify-helper@example.com", "Notify Helper");
    const hirer = await signup("notify-hirer@example.com", "Notify Hirer");
    await request(app)
      .patch("/api/users/me/services")
      .set("Authorization", `Bearer ${helper.token}`)
      .send({
        offerServices: true,
        services: [{ category: "Moving & Heavy Lifting", rateType: "hourly", rateAmount: 35 }],
      });
    const posted = await request(app)
      .post("/api/custom-requests")
      .set("Authorization", `Bearer ${hirer.token}`)
      .send({
        title: "Need moving help",
        description: "Need someone to help move a sofa this weekend.",
        country: "US",
        city: "Austin",
        postalCode: "78704",
        budgetType: "flat",
        budgetAmount: 50,
      });
    expect(posted.status).toBe(201);
    await request(app)
      .post(`/api/custom-requests/${posted.body.request.id}/available`)
      .set("Authorization", `Bearer ${helper.token}`);

    const listed = await request(app).get("/api/notifications").set("Authorization", `Bearer ${hirer.token}`);
    expect(listed.body.items.length).toBeGreaterThan(0);
    const firstId = listed.body.items[0].id as string;

    const dismissed = await request(app)
      .post("/api/notifications/dismiss")
      .set("Authorization", `Bearer ${hirer.token}`)
      .send({ id: firstId });
    expect(dismissed.status).toBe(200);

    const afterOne = await request(app).get("/api/notifications").set("Authorization", `Bearer ${hirer.token}`);
    expect(afterOne.body.items.some((item: { id: string }) => item.id === firstId)).toBe(false);

    const remaining = await request(app).get("/api/notifications").set("Authorization", `Bearer ${hirer.token}`);
    if (remaining.body.items.length) {
      const cleared = await request(app).post("/api/notifications/dismiss-all").set("Authorization", `Bearer ${hirer.token}`);
      expect(cleared.status).toBe(200);
    }
    const afterAll = await request(app).get("/api/notifications").set("Authorization", `Bearer ${hirer.token}`);
    expect(afterAll.body.items).toEqual([]);
    expect(afterAll.body.count).toBe(0);
  });

  it("lets helpers post Offer Help listings and hirers browse them", async () => {
    const helper = await signup("offer-help@example.com", "Offer Helper");
    const posted = await request(app)
      .post("/api/custom-requests/help-offers")
      .set("Authorization", `Bearer ${helper.token}`)
      .send({
        title: "Weekend furniture assembly",
        description: "I can assemble desks, shelves, and beds around Austin.",
        rateType: "hourly",
        rateAmount: 32,
        categoryGroup: "Home & Repairs",
      });
    expect(posted.status).toBe(201);
    expect(posted.body.user.offerServices).toBe(true);

    const listed = await request(app).get("/api/custom-requests/help-offers?city=Austin");
    expect(listed.status).toBe(200);
    expect(listed.body.offers.some((item: { title: string }) => item.title === "Weekend furniture assembly")).toBe(true);
  });

  it("persists the Offer Services toggle and lets that helper accept a job", async () => {
    const helper = await signup("settings-helper@example.com", "Settings Helper");
    const hirer = await signup("settings-hirer@example.com", "Settings Hirer");
    await activate(helper.token);
    await activate(hirer.token);

    const toggled = await request(app)
      .patch("/api/users/me/settings")
      .set("Authorization", `Bearer ${helper.token}`)
      .send({ offerServices: true, notifyInApp: true, notifyEmail: true });
    expect(toggled.status).toBe(200);
    expect(toggled.body.user.offerServices).toBe(true);

    await request(app)
      .patch("/api/users/me/services")
      .set("Authorization", `Bearer ${helper.token}`)
      .send({
        offerServices: true,
        services: [{ category: "Moving & Heavy Lifting", rateType: "hourly", rateAmount: 40 }],
      });

    const booking = await request(app)
      .post("/api/bookings")
      .set("Authorization", `Bearer ${hirer.token}`)
      .send({
        helperId: helper.user.id,
        category: "Moving & Heavy Lifting",
        description: "Need help moving a sofa this weekend.",
        city: "Austin",
        postalCode: "78704",
      });
    expect(booking.status).toBe(201);

    await request(app)
      .patch("/api/users/me/settings")
      .set("Authorization", `Bearer ${helper.token}`)
      .send({ offerServices: false });
    const blockedAccept = await request(app)
      .post(`/api/jobs/${booking.body.job.id}/accept`)
      .set("Authorization", `Bearer ${helper.token}`);
    expect(blockedAccept.status).toBe(400);
    expect(blockedAccept.body.code).toBe("OFFER_SERVICES_REQUIRED");

    await request(app)
      .patch("/api/users/me/settings")
      .set("Authorization", `Bearer ${helper.token}`)
      .send({ offerServices: true });
    const accepted = await request(app)
      .post(`/api/jobs/${booking.body.job.id}/accept`)
      .set("Authorization", `Bearer ${helper.token}`);
    expect(accepted.status).toBe(200);
    expect(accepted.body.job.status).toBe("hired");
  });

  it("stores advertising and partnership inquiries", async () => {
    const inquiry = await request(app).post("/api/partners/inquiries").send({
      name: "Local Cafe",
      email: "hello@localcafe.example",
      company: "Local Cafe",
      kind: "local",
      message: "We want to advertise weekend brunch to nearby Bunny users.",
    });
    expect(inquiry.status).toBe(201);
    expect(inquiry.body.ok).toBe(true);
    const stored = await prisma.partnerInquiry.findUnique({ where: { id: inquiry.body.inquiry.id } });
    expect(stored?.email).toBe("hello@localcafe.example");
  });
});

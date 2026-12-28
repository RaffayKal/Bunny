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
  return res.body as { token: string; user: { id: string; email: string } };
}

async function makeAdmin(userId: string) {
  await prisma.user.update({ where: { id: userId }, data: { isAdmin: true } });
}

describe("Owner Control Center", () => {
  beforeAll(async () => {
    execSync("npx prisma db push --skip-generate --accept-data-loss", {
      cwd: path.resolve(root, ".."),
      env: { ...process.env, DATABASE_URL: "file:./test.db" },
      stdio: "pipe",
    });
  });

  it("rejects non-admin access to control center endpoints", async () => {
    const member = await signup("cc-member@example.com", "Member");
    const denied = await request(app).get("/api/admin/reports").set("Authorization", `Bearer ${member.token}`);
    expect(denied.status).toBe(403);
  });

  it("lets members file reports and owners act on the unified queue", async () => {
    const admin = await signup("cc-admin@example.com", "Owner");
    await makeAdmin(admin.user.id);
    const reporter = await signup("cc-reporter@example.com", "Reporter");
    const target = await signup("cc-target@example.com", "Target");

    const filed = await request(app)
      .post("/api/reports")
      .set("Authorization", `Bearer ${reporter.token}`)
      .send({ targetType: "user", targetId: target.user.id, reason: "harassment", details: "Repeated unwanted contact." });
    expect(filed.status).toBe(201);

    const queue = await request(app)
      .get("/api/admin/reports?status=open&type=user")
      .set("Authorization", `Bearer ${admin.token}`);
    expect(queue.status).toBe(200);
    expect(queue.body.reports.length).toBeGreaterThan(0);
    const reportId = queue.body.reports.find((item: { targetId: string }) => item.targetId === target.user.id).id;

    const assigned = await request(app)
      .post(`/api/admin/reports/${reportId}/assign`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({});
    expect(assigned.status).toBe(200);
    expect(assigned.body.report.status).toBe("in_review");

    const noted = await request(app)
      .post(`/api/admin/reports/${reportId}/notes`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ body: "Reviewing reporter evidence." });
    expect(noted.status).toBe(200);

    const warned = await request(app)
      .post(`/api/admin/reports/${reportId}/act`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ action: "warn", reason: "First warning for harassment" });
    expect(warned.status).toBe(200);
    expect(warned.body.report.status).toBe("resolved");
  });

  it("suspends with duration, bans, enforces login, and force-logs out", async () => {
    const admin = await signup("cc-admin2@example.com", "Owner Two");
    await makeAdmin(admin.user.id);
    const member = await signup("cc-suspend@example.com", "Suspend Me");

    const suspended = await request(app)
      .post(`/api/admin/members/${member.user.id}/suspend`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ reason: "Safety review", durationHours: 24 });
    expect(suspended.status).toBe(200);
    expect(suspended.body.user.suspended).toBe(true);

    const blocked = await request(app).post("/api/auth/signin").send({
      email: member.user.email,
      password: "password123",
    });
    expect(blocked.status).toBe(403);
    expect(blocked.body.error).toMatch(/suspended/i);

    const unsuspended = await request(app)
      .post(`/api/admin/members/${member.user.id}/unsuspend`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ reason: "Review complete" });
    expect(unsuspended.status).toBe(200);

    const banned = await request(app)
      .post(`/api/admin/members/${member.user.id}/ban`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ reason: "Repeated abuse" });
    expect(banned.status).toBe(200);
    expect(banned.body.user.banned).toBe(true);

    const listedBanned = await request(app)
      .get(`/api/admin/users?q=${encodeURIComponent(member.user.email)}`)
      .set("Authorization", `Bearer ${admin.token}`);
    expect(listedBanned.status).toBe(200);
    expect(listedBanned.body.users[0]?.banned).toBe(true);
    expect(listedBanned.body.users[0]?.suspended).toBe(true);

    const bannedSignin = await request(app).post("/api/auth/signin").send({
      email: member.user.email,
      password: "password123",
    });
    expect(bannedSignin.status).toBe(403);
    expect(bannedSignin.body.error).toMatch(/banned/i);

    const unbanned = await request(app)
      .post(`/api/admin/members/${member.user.id}/unban`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ reason: "Appeal accepted" });
    expect(unbanned.status).toBe(200);

    const signedIn = await request(app).post("/api/auth/signin").send({
      email: member.user.email,
      password: "password123",
    });
    expect(signedIn.status).toBe(200);

    const logout = await request(app)
      .post(`/api/admin/members/${member.user.id}/force-logout`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ reason: "Session reset" });
    expect(logout.status).toBe(200);

    const stale = await request(app).get("/api/auth/me").set("Authorization", `Bearer ${signedIn.body.token}`);
    expect(stale.status).toBe(401);
  });

  it("blocks deletion while a payout is pending and hides services from the job board", async () => {
    const admin = await signup("cc-admin3@example.com", "Owner Three");
    await makeAdmin(admin.user.id);
    const helper = await signup("cc-helper@example.com", "Helper");
    await prisma.user.update({
      where: { id: helper.user.id },
      data: { offerServices: true, membershipStatus: "active", membershipExpiresAt: new Date(Date.now() + 86400000) },
    });
    const service = await prisma.helperService.create({
      data: {
        userId: helper.user.id,
        category: "House Cleaning",
        title: "Deep clean",
        description: "Kitchen and bath reset",
        rateType: "flat",
        rateAmount: 80,
      },
    });

    const hidden = await request(app)
      .patch(`/api/admin/services/${service.id}`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ hidden: true, hiddenReason: "Policy review" });
    expect(hidden.status).toBe(200);
    expect(hidden.body.service.hidden).toBe(true);

    const board = await request(app).get("/api/jobs/board");
    const titles = (board.body.services || []).map((item: { title: string }) => item.title);
    expect(titles).not.toContain("Deep clean");

    const hirer = await signup("cc-hirer@example.com", "Hirer");
    const job = await prisma.job.create({
      data: {
        posterId: hirer.user.id,
        hiredHelperId: helper.user.id,
        title: "Held payout job",
        category: "House Cleaning",
        description: "Need a held payment job for deletion lock.",
        city: "Austin",
        postalCode: "78704",
        budgetType: "flat",
        budgetAmount: 50,
        status: "in_progress",
      },
    });
    await prisma.jobPayment.create({
      data: {
        jobId: job.id,
        hirerId: hirer.user.id,
        workerId: helper.user.id,
        amount: 50,
        status: "held_in_escrow",
        receiptNumber: `RCPT-${RUN}`,
      },
    });

    const blockedDelete = await request(app)
      .delete(`/api/admin/members/${helper.user.id}`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ reason: "Cleanup attempt", confirm: "DELETE" });
    expect(blockedDelete.status).toBe(409);
    expect(blockedDelete.body.code).toBe("ACCOUNT_DELETE_BLOCKED");
  });

  it("keeps membership at 99 cents, requires Dating confirm, and records audit filters", async () => {
    const admin = await signup("cc-admin4@example.com", "Owner Four");
    await makeAdmin(admin.user.id);

    const price = await request(app)
      .put("/api/admin/settings")
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ membershipPriceCents: 199 });
    expect(price.status).toBe(400);

    await prisma.appSetting.upsert({
      where: { key: "datingEnabled" },
      update: { value: "false" },
      create: { key: "datingEnabled", value: "false" },
    });
    const unconfirmed = await request(app)
      .put("/api/admin/settings")
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ datingEnabled: true });
    expect(unconfirmed.status).toBe(400);

    const overview = await request(app)
      .get("/api/admin/control/overview?range=7d")
      .set("Authorization", `Bearer ${admin.token}`);
    expect(overview.status).toBe(200);
    expect(overview.body.totals.totalUsers).toBeGreaterThan(0);

    const audit = await request(app)
      .get("/api/admin/audit-log?q=settings")
      .set("Authorization", `Bearer ${admin.token}`);
    expect(audit.status).toBe(200);
    expect(Array.isArray(audit.body.logs)).toBe(true);
  });

  it("runs bulk member actions and refuses play tester accounts", async () => {
    const admin = await signup("cc-bulk-admin@example.com", "Bulk Admin");
    await makeAdmin(admin.user.id);
    const member = await signup("cc-bulk-member@example.com", "Bulk Member");
    const tester = await prisma.user.upsert({
      where: { email: "tester01@playbunny.app" },
      update: { banned: false, suspended: false },
      create: {
        email: "tester01@playbunny.app",
        passwordHash: "x",
        name: "Tester 01",
        city: "Austin",
        country: "US",
        postalCode: "78704",
      },
    });

    const suspended = await request(app)
      .post("/api/admin/members/bulk")
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ userIds: [member.user.id], action: "suspend", reason: "Bulk suspend test", durationHours: 24 });
    expect(suspended.status).toBe(200);
    expect(suspended.body.updated).toBe(1);

    const unsuspended = await request(app)
      .post("/api/admin/members/bulk")
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ userIds: [member.user.id], action: "unsuspend", reason: "Bulk unsuspend test" });
    expect(unsuspended.status).toBe(200);

    const blocked = await request(app)
      .post(`/api/admin/members/${tester.id}/suspend`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ reason: "Should not suspend tester", durationHours: 24 });
    expect(blocked.status).toBe(403);

    const skipped = await request(app)
      .post("/api/admin/members/bulk")
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ userIds: [tester.id], action: "ban", reason: "Should skip tester" });
    expect(skipped.status).toBe(200);
    expect(skipped.body.updated).toBe(0);
    const still = await prisma.user.findUnique({ where: { id: tester.id } });
    expect(still?.banned).toBe(false);
  });
});

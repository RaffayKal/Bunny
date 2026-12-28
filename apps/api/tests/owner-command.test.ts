import { afterEach, beforeAll, describe, expect, it } from "vitest";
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
process.env.XAI_API_KEY = "";

const { createApp } = await import("../src/app.ts");
const { prisma } = await import("../src/db.ts");
const { sentEmails } = await import("../src/lib/email.ts");
const { writeSetting, SETTING_KEYS } = await import("../src/lib/settings.ts");
const { enableDatingForTests } = await import("./helpers.ts");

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
  await request(app)
    .post("/api/dating/age-verify")
    .set("Authorization", `Bearer ${res.body.token}`)
    .send({ dateOfBirth: "1994-06-15", confirm18: true });
  return res.body as { token: string; user: { id: string; email: string } };
}

async function adminAccount() {
  const account = await signup(`owner-cmd-${Date.now()}-${Math.random().toString(16).slice(2)}@example.com`, "Owner");
  await prisma.user.update({ where: { id: account.user.id }, data: { isAdmin: true } });
  return account;
}

async function restoreControls() {
  await writeSetting(SETTING_KEYS.maintenanceMode, "false");
  await writeSetting(SETTING_KEYS.jobsEnabled, "true");
  await writeSetting(SETTING_KEYS.marketplaceEnabled, "true");
  await writeSetting(SETTING_KEYS.datingEnabled, "true");
  await writeSetting(SETTING_KEYS.datingActive, "true");
  await writeSetting(SETTING_KEYS.allowNewSignups, "true");
}

describe("Owner Command Center controls", () => {
  beforeAll(async () => {
    execSync("npx prisma db push --skip-generate --accept-data-loss", {
      cwd: path.resolve(root, ".."),
      env: { ...process.env, DATABASE_URL: "file:./test.db" },
      stdio: "pipe",
    });
    await enableDatingForTests();
  });

  afterEach(async () => {
    await restoreControls();
  });

  it("blocks non-admins from new owner endpoints", async () => {
    const member = await signup(`owner-member-${Date.now()}@example.com`, "Member");
    const deniedReply = await request(app)
      .post("/api/admin/escalations/missing/reply")
      .set("Authorization", `Bearer ${member.token}`)
      .send({ message: "Nope" });
    expect(deniedReply.status).toBe(403);

    const deniedBroadcast = await request(app)
      .post("/api/admin/broadcast")
      .set("Authorization", `Bearer ${member.token}`)
      .send({ audience: "all_users", subject: "Hi", message: "Hello", dryRun: true });
    expect(deniedBroadcast.status).toBe(403);

    const deniedAssistant = await request(app)
      .post("/api/admin/assistant")
      .set("Authorization", `Bearer ${member.token}`)
      .send({ message: "Show overview metrics" });
    expect(deniedAssistant.status).toBe(403);

    const deniedExecute = await request(app)
      .post("/api/admin/assistant/execute")
      .set("Authorization", `Bearer ${member.token}`)
      .send({ action: "grant_membership", params: { user: member.user.email } });
    expect(deniedExecute.status).toBe(403);
  });

  it("lets the owner reply to an escalation and writes an audit log", async () => {
    const admin = await adminAccount();
    const created = await request(app).post("/api/ops/assist").send({
      message: "Please escalate this billing dispute to the owner.",
      category: "billing",
      requestOwner: true,
      contactEmail: "ticket-user@example.com",
      contactName: "Ticket User",
    });
    expect(created.body.ticketId).toBeTruthy();
    const mailStart = sentEmails.length;

    const replied = await request(app)
      .post(`/api/admin/escalations/${created.body.ticketId}/reply`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ message: "We are reviewing the charge and will follow up shortly." });
    expect(replied.status).toBe(200);
    expect(replied.body.escalation.status).toBe("in_review");
    expect(replied.body.escalation.transcript.some((turn: { role: string; text: string }) => turn.role === "owner" && turn.text.includes("reviewing the charge"))).toBe(true);

    const notices = sentEmails.slice(mailStart);
    expect(notices.some((email) => email.to === "ticket-user@example.com" && email.subject.startsWith("Re: [Bunny Support]"))).toBe(true);

    const audit = await prisma.adminAuditLog.findFirst({
      where: { action: "reply_ops_escalation", targetId: created.body.ticketId },
    });
    expect(audit).toBeTruthy();
  });

  it("toggles kill switches, pauses member writes, and lets admins bypass", async () => {
    const admin = await adminAccount();
    const member = await signup(`owner-pause-${Date.now()}@example.com`, "Paused Member");

    const toggled = await request(app)
      .put("/api/admin/settings")
      .set("Authorization", `Bearer ${admin.token}`)
      .send({
        maintenanceMode: false,
        jobsEnabled: false,
        marketplaceEnabled: false,
        datingEnabled: false,
        confirmDatingToggle: true,
        announcementBanner: "Owner desk is live",
      });
    expect(toggled.status).toBe(200);
    expect(toggled.body.settings.jobsEnabled).toBe(false);
    expect(toggled.body.settings.marketplaceEnabled).toBe(false);
    expect(toggled.body.settings.datingEnabled).toBe(false);

    const meta = await request(app).get("/api/meta");
    expect(meta.body.jobsEnabled).toBe(false);
    expect(meta.body.announcementBanner).toBe("Owner desk is live");

    const jobPayload = {
      title: "Paused moving help",
      description: "Need help moving two boxes across town this weekend.",
      category: "Moving & Heavy Lifting",
      country: "US",
      city: "Austin",
      postalCode: "78704",
      budgetType: "flat",
      budgetAmount: 40,
    };
    const blockedJob = await request(app).post("/api/jobs").set("Authorization", `Bearer ${member.token}`).send(jobPayload);
    expect(blockedJob.status).toBe(503);
    expect(blockedJob.body.code).toBe("JOBS_PAUSED");

    const blockedListing = await request(app)
      .post("/api/marketplace/listings")
      .set("Authorization", `Bearer ${member.token}`)
      .send({
        title: "Oak dining table",
        description: "Solid oak table with six chairs. Pickup in Austin.",
        priceCents: 18000,
        category: "Furniture",
        condition: "good",
        fulfillment: "pickup",
        country: "US",
        city: "Austin",
      });
    expect(blockedListing.status).toBe(503);

    const blockedDating = await request(app)
      .post("/api/dating/someone/pass")
      .set("Authorization", `Bearer ${member.token}`);
    expect(blockedDating.status).toBe(404);
    expect(blockedDating.body.error).toBe("Dating is not currently available");

    const adminJob = await request(app).post("/api/jobs").set("Authorization", `Bearer ${admin.token}`).send(jobPayload);
    expect(adminJob.status).toBe(201);

    await request(app)
      .put("/api/admin/settings")
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ maintenanceMode: true, jobsEnabled: true, marketplaceEnabled: true, datingEnabled: true, confirmDatingToggle: true, announcementBanner: "" });

    const blockedWrite = await request(app)
      .patch("/api/users/me")
      .set("Authorization", `Bearer ${member.token}`)
      .send({ bio: "Should pause during maintenance" });
    expect(blockedWrite.status).toBe(503);
    expect(blockedWrite.body.code).toBe("MAINTENANCE_MODE");

    const adminWrite = await request(app)
      .patch("/api/users/me")
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ bio: "Owner can still update during maintenance" });
    expect(adminWrite.status).toBe(200);

    const audit = await prisma.adminAuditLog.findFirst({
      where: { actorId: admin.user.id, action: "update_settings" },
      orderBy: { createdAt: "desc" },
    });
    expect(audit).toBeTruthy();
  });

  it("previews and sends an owner broadcast", async () => {
    const admin = await adminAccount();
    await signup(`broadcast-user-${Date.now()}@example.com`, "Broadcast User");
    const mailStart = sentEmails.length;

    const preview = await request(app)
      .post("/api/admin/broadcast")
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ audience: "all_users", subject: "Bunny update", message: "Hello members", dryRun: true });
    expect(preview.status).toBe(200);
    expect(preview.body.recipientCount).toBeGreaterThan(0);
    expect(preview.body.sentCount).toBeUndefined();
    expect(sentEmails.length).toBe(mailStart);

    const sent = await request(app)
      .post("/api/admin/broadcast")
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ audience: "all_users", subject: "Bunny update", message: "Hello members", dryRun: false });
    expect(sent.status).toBe(200);
    expect(sent.body.sentCount).toBe(sent.body.recipientCount);
    expect(sentEmails.length).toBeGreaterThan(mailStart);

    const audit = await prisma.adminAuditLog.findFirst({
      where: { actorId: admin.user.id, action: "owner_broadcast" },
    });
    expect(audit).toBeTruthy();
  });

  it("runs owner assistant reads and approved writes", async () => {
    const admin = await adminAccount();
    const member = await signup(`assist-member-${Date.now()}@example.com`, "Assist Member");

    const overview = await request(app)
      .post("/api/admin/assistant")
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ helper: "chief", message: "Show overview metrics" });
    expect(overview.status).toBe(200);
    expect(overview.body.kind).toBe("read");
    expect(overview.body.results.totalUsers).toBeGreaterThan(0);

    const lookup = await request(app)
      .post("/api/admin/assistant")
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ helper: "members", message: `Find user ${member.user.email}` });
    expect(lookup.status).toBe(200);
    expect(lookup.body.results.user.email).toBe(member.user.email);

    const plan = await request(app)
      .post("/api/admin/assistant")
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ helper: "members", message: `Grant membership to ${member.user.email}` });
    expect(plan.status).toBe(200);
    expect(plan.body.kind).toBe("write_plan");
    expect(plan.body.plan.action).toBe("grant_membership");
    expect(plan.body.plan.requiresApproval).toBe(true);

    const executed = await request(app)
      .post("/api/admin/assistant/execute")
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ action: plan.body.plan.action, params: plan.body.plan.params });
    expect(executed.status).toBe(200);
    expect(executed.body.ok).toBe(true);

    const updated = await prisma.user.findUnique({ where: { id: member.user.id } });
    expect(updated?.membershipStatus).toBe("active");

    const audit = await prisma.adminAuditLog.findFirst({
      where: { actorId: admin.user.id, action: "grant_membership", targetId: member.user.id },
    });
    expect(audit).toBeTruthy();
  });
});

import { beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { execSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(fileURLToPath(import.meta.url));
process.env.DATABASE_URL = "file:./codex-findings.db";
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

async function staff(email: string, name: string, role: string) {
  const user = await signup(email, name);
  await prisma.user.update({ where: { id: user.user.id }, data: { isAdmin: true, staffRole: role } });
  return user;
}

describe("Codex Control Center findings", () => {
  beforeAll(async () => {
    execSync("npx prisma db push --skip-generate --accept-data-loss", {
      cwd: path.resolve(root, ".."),
      env: { ...process.env, DATABASE_URL: "file:./codex-findings.db" },
      stdio: "pipe",
    });
  });

  it("sorts reports by severity rank rather than text", async () => {
    const admin = await staff("rank-admin@example.com", "Owner", "owner");
    const reporter = await signup("rank-reporter@example.com", "Reporter");
    const low = await signup("rank-low@example.com", "Low");
    const critical = await signup("rank-critical@example.com", "Critical");
    await prisma.platformReport.create({
      data: { reporterId: reporter.user.id, reportedUserId: low.user.id, targetType: "user", targetId: low.user.id, reason: "spam", severity: "low", status: "open" },
    });
    await prisma.platformReport.create({
      data: { reporterId: reporter.user.id, reportedUserId: critical.user.id, targetType: "user", targetId: critical.user.id, reason: "safety", severity: "critical", status: "open" },
    });
    const queue = await request(app).get("/api/admin/reports?status=open&pageSize=10").set("Authorization", `Bearer ${admin.token}`);
    expect(queue.status).toBe(200);
    const ours = queue.body.reports.filter((item: { targetId: string }) => item.targetId === low.user.id || item.targetId === critical.user.id);
    expect(ours[0].severity).toBe("critical");
  });

  it("blocks read-only and limited staff from admin and platform writes", async () => {
    const owner = await staff("perm-owner@example.com", "Owner", "owner");
    const readonly = await staff("perm-ro@example.com", "Reader", "readonly");
    const support = await staff("perm-support@example.com", "Support", "support");
    const member = await signup("perm-member@example.com", "Member");

    const readonlySuspend = await request(app)
      .post(`/api/admin/members/${member.user.id}/suspend`)
      .set("Authorization", `Bearer ${readonly.token}`)
      .send({ reason: "Should be blocked" });
    expect(readonlySuspend.status).toBe(403);

    const supportHealth = await request(app)
      .post("/api/admin/health/settings")
      .set("Authorization", `Bearer ${support.token}`)
      .send({ maintenanceMode: true });
    expect(supportHealth.status).toBe(403);

    const supportPayout = await request(app)
      .post(`/api/admin/payouts/${member.user.id}/hold`)
      .set("Authorization", `Bearer ${support.token}`)
      .send({ hold: true, reason: "Should be blocked" });
    expect(supportPayout.status).toBe(403);

    const ownerHold = await request(app)
      .post(`/api/admin/payouts/${member.user.id}/hold`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ hold: true, reason: "Risk review" });
    expect(ownerHold.status).toBe(200);
  });

  it("rejects blank or invalid one-user broadcasts instead of emailing everyone", async () => {
    const admin = await staff("cast-admin@example.com", "Owner", "owner");
    const blank = await request(app)
      .post("/api/admin/notify")
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ audience: "one", userId: "  ", subject: "Hello", message: "Should not send", dryRun: false });
    expect(blank.status).toBe(400);

    const missing = await request(app)
      .post("/api/admin/notify")
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ audience: "one", subject: "Hello", message: "Should not send", dryRun: false });
    expect(missing.status).toBe(400);

    const invalid = await request(app)
      .post("/api/admin/notify")
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ audience: "one", userId: "missing-user", subject: "Hello", message: "Should not send", dryRun: false });
    expect(invalid.status).toBe(404);

    const history = await prisma.broadcastRecord.count({ where: { subject: "Hello" } });
    expect(history).toBe(0);
  });

  it("rate-limits appeal password checks and hides unrestricted-account success", async () => {
    const member = await signup("appeal-open@example.com", "Open");
    const unrestricted = await request(app).post("/api/appeals").send({
      email: member.user.email,
      password: "password123",
      reason: "Please review this restriction.",
    });
    expect(unrestricted.status).toBe(401);
    expect(unrestricted.body.error).toMatch(/incorrect/i);

    const previous = process.env.RATE_LIMIT_DISABLED;
    process.env.RATE_LIMIT_DISABLED = "false";
    let limited = 0;
    for (let i = 0; i < 25; i += 1) {
      const res = await request(app).post("/api/appeals").send({
        email: member.user.email,
        password: "wrong-password",
        reason: "Please review this restriction.",
      });
      if (res.status === 429) limited += 1;
    }
    process.env.RATE_LIMIT_DISABLED = previous;
    expect(limited).toBeGreaterThan(0);
  });

  it("blocks job and marketplace releases while payouts are on hold", async () => {
    const helper = await signup("hold-helper@example.com", "Helper");
    const hirer = await signup("hold-hirer@example.com", "Hirer");
    await prisma.user.update({
      where: { id: helper.user.id },
      data: { payoutHold: true, payoutHoldReason: "Review", payoutAccountStatus: "active" },
    });
    const job = await prisma.job.create({
      data: {
        posterId: hirer.user.id,
        hiredHelperId: helper.user.id,
        title: "Held payout job",
        category: "House Cleaning",
        description: "Need a held payment job for payout hold.",
        city: "Austin",
        postalCode: "78704",
        budgetType: "flat",
        budgetAmount: 50,
        status: "completed",
      },
    });
    await prisma.jobPayment.create({
      data: {
        jobId: job.id,
        hirerId: hirer.user.id,
        workerId: helper.user.id,
        amount: 50,
        status: "held_in_escrow",
        receiptNumber: `HOLD-${RUN}`,
      },
    });
    const { releaseJobPayment } = await import("../src/lib/payments.ts");
    await expect(releaseJobPayment(job.id, { allowDisputed: true })).rejects.toMatchObject({ status: 409, code: "PAYOUT_HOLD" });

    const listing = await prisma.marketplaceListing.create({
      data: {
        sellerId: helper.user.id,
        title: "Held listing",
        description: "Marketplace listing for payout hold.",
        category: "Home",
        condition: "good",
        fulfillment: "pickup",
        priceCents: 2500,
        city: "Austin",
        status: "sold",
      },
    });
    const order = await prisma.marketplaceOrder.create({
      data: {
        listingId: listing.id,
        buyerId: hirer.user.id,
        sellerId: helper.user.id,
        status: "completed",
        amountCents: 2500,
      },
    });
    await prisma.marketplacePayment.create({
      data: {
        orderId: order.id,
        listingId: listing.id,
        buyerId: hirer.user.id,
        sellerId: helper.user.id,
        amountCents: 2500,
        status: "held_in_escrow",
        receiptNumber: `MHOLD-${RUN}`,
      },
    });
    const { releaseMarketplacePayment } = await import("../src/lib/marketplacePayments.ts");
    await expect(releaseMarketplacePayment(order.id, { allowDisputed: true })).rejects.toMatchObject({ status: 409, code: "PAYOUT_HOLD" });
  });

  it("rejects account-only content removal and whitespace handoff reasons", async () => {
    const admin = await staff("act-admin@example.com", "Owner", "owner");
    const reporter = await signup("act-reporter@example.com", "Reporter");
    const target = await signup("act-target@example.com", "Target");
    const report = await prisma.platformReport.create({
      data: { reporterId: reporter.user.id, reportedUserId: target.user.id, targetType: "user", targetId: target.user.id, reason: "spam", severity: "low", status: "open" },
    });
    const removed = await request(app)
      .post(`/api/admin/reports/${report.id}/act`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ action: "remove_content", reason: "Remove account content" });
    expect(removed.status).toBe(400);

    const job = await prisma.job.create({
      data: {
        posterId: reporter.user.id,
        hiredHelperId: target.user.id,
        title: "PIN job",
        category: "House Cleaning",
        description: "Need a job for PIN reset validation.",
        city: "Austin",
        postalCode: "78704",
        budgetType: "flat",
        budgetAmount: 40,
        status: "hired",
        checkInPin: "1234",
      },
    });
    const badPin = await request(app)
      .post(`/api/admin/handoffs/jobs/${job.id}/reset-pin`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ reason: "   " });
    expect(badPin.status).toBe(400);
    const unchanged = await prisma.job.findUnique({ where: { id: job.id } });
    expect(unchanged?.checkInPin).toBe("1234");
  });

  it("records lastLoginAt for ordinary members and writes catalog jobs to public categories", async () => {
    const member = await signup("login-member@example.com", "Member");
    const before = await prisma.user.findUnique({ where: { id: member.user.id } });
    expect(before?.lastLoginAt).toBeNull();
    const signedIn = await request(app).post("/api/auth/signin").send({ email: member.user.email, password: "password123" });
    expect(signedIn.status).toBe(200);
    const after = await prisma.user.findUnique({ where: { id: member.user.id } });
    expect(after?.lastLoginAt).toBeTruthy();

    const admin = await staff("cat-admin@example.com", "Owner", "owner");
    const created = await request(app)
      .post("/api/admin/catalog")
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ kind: "job", name: `Window Washing ${RUN}`, groupName: "Home" });
    expect(created.status).toBe(201);
    const category = await prisma.platformCategory.findUnique({ where: { slug: `window-washing-${RUN}` } });
    expect(category?.name).toBe(`Window Washing ${RUN}`);
    expect(category?.active).toBe(true);
  });

  it("replays stored webhooks through the real handler and rejects unsupported types", async () => {
    const admin = await staff("hook-admin@example.com", "Owner", "owner");
    const member = await signup("hook-member@example.com", "Member");
    await prisma.stripeWebhookEvent.create({
      data: {
        id: `evt_setup_${RUN}`,
        type: "checkout.session.completed",
        payload: JSON.stringify({
          type: "checkout.session.completed",
          data: { object: { id: "cs_setup", mode: "setup", metadata: { userId: member.user.id } } },
        }),
      },
    });
    const setupReplay = await request(app)
      .post(`/api/admin/health/webhooks/evt_setup_${RUN}/replay`)
      .set("Authorization", `Bearer ${admin.token}`);
    expect(setupReplay.status).toBe(200);
    const afterSetup = await prisma.user.findUnique({ where: { id: member.user.id } });
    expect(afterSetup?.membershipStatus).not.toBe("active");

    await prisma.stripeWebhookEvent.create({
      data: { id: `evt_unknown_${RUN}`, type: "charge.succeeded", payload: JSON.stringify({ type: "charge.succeeded", data: { object: {} } }) },
    });
    const unknown = await request(app)
      .post(`/api/admin/health/webhooks/evt_unknown_${RUN}/replay`)
      .set("Authorization", `Bearer ${admin.token}`);
    expect(unknown.status).toBe(400);
  });
});

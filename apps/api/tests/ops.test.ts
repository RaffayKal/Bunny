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
process.env.GEMINI_API_KEY = "";
process.env.GROQ_API_KEY = "";
process.env.OPENROUTER_API_KEY = "";
process.env.XAI_API_KEY = "";
process.env.BUNNY_AI_PROJECT_TYPE = "underground";
process.env.BUNNY_AI_STEALTH = "true";

const { createApp } = await import("../src/app.ts");
const { prisma } = await import("../src/db.ts");
const { sentEmails } = await import("../src/lib/email.ts");
const { setAiFetchForTests } = await import("../src/lib/ai/providers.ts");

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

async function adminAccount() {
  const account = await signup(`ops-admin-${Date.now()}-${Math.random().toString(16).slice(2)}@example.com`, "Ops Owner");
  await prisma.user.update({ where: { id: account.user.id }, data: { isAdmin: true } });
  return account;
}

describe("Bunny Desk ops escalations", () => {
  beforeAll(() => {
    execSync("npx prisma db push --skip-generate --accept-data-loss", {
      cwd: path.resolve(root, ".."),
      env: { ...process.env, DATABASE_URL: "file:./test.db" },
      stdio: "pipe",
    });
  });

  afterEach(() => {
    process.env.GEMINI_API_KEY = "";
    process.env.GROQ_API_KEY = "";
    process.env.OPENROUTER_API_KEY = "";
    process.env.XAI_API_KEY = "";
    setAiFetchForTests();
  });

  it("answers routine verification and membership questions without escalating", async () => {
    const before = await prisma.opsEscalation.count();
    const verify = await request(app).post("/api/ops/assist").send({
      message: "How do I verify my Bunny account?",
      category: "support",
    });
    expect(verify.status).toBe(200);
    expect(verify.body.escalated).toBe(false);
    expect(verify.body.ticketId).toBeUndefined();
    expect(String(verify.body.reply).toLowerCase()).toMatch(/verif/);

    const membership = await request(app).post("/api/ops/assist").send({
      message: "What does membership cost?",
      category: "billing",
    });
    expect(membership.status).toBe(200);
    expect(membership.body.escalated).toBe(false);
    expect(String(membership.body.reply)).toMatch(/\$0\.99/);
    expect(await prisma.opsEscalation.count()).toBe(before);
  });

  it("escalates disputes, HR, safety, and explicit owner requests", async () => {
    const admin = await adminAccount();
    const visitor = await signup(`ops-user-${Date.now()}@example.com`, "Desk Visitor");
    const mailStart = sentEmails.length;

    const dispute = await request(app)
      .post("/api/ops/assist")
      .set("Authorization", `Bearer ${visitor.token}`)
      .send({ message: "I need a refund for a billing dispute on my membership.", category: "billing" });
    expect(dispute.status).toBe(200);
    expect(dispute.body.escalated).toBe(true);
    expect(dispute.body.ticketId).toBeTruthy();
    expect(dispute.body.category).toMatch(/billing|dispute/);
    expect(String(dispute.body.reply)).toMatch(/Escalated to the Bunny owner/);

    const hr = await request(app).post("/api/ops/assist").send({
      message: "I want to apply for a contractor role with Bunny HR.",
      category: "hr",
      contactEmail: "candidate@example.com",
      contactName: "Casey Candidate",
    });
    expect(hr.status).toBe(200);
    expect(hr.body.escalated).toBe(true);
    expect(hr.body.category).toBe("hr");

    const safety = await request(app).post("/api/ops/assist").send({
      message: "I need to report harassment and a safety issue.",
      category: "safety",
    });
    expect(safety.status).toBe(200);
    expect(safety.body.escalated).toBe(true);
    expect(safety.body.priority).toBe("urgent");

    const owner = await request(app).post("/api/ops/assist").send({
      message: "How do I verify my account?",
      requestOwner: true,
      contactEmail: "guest@example.com",
    });
    expect(owner.status).toBe(200);
    expect(owner.body.escalated).toBe(true);

    const stored = await prisma.opsEscalation.findMany({
      where: { id: { in: [dispute.body.ticketId, hr.body.ticketId, safety.body.ticketId, owner.body.ticketId] } },
    });
    expect(stored).toHaveLength(4);
    expect(stored.every((row) => row.needsOwner && row.status === "open" && row.ownerNotifiedAt)).toBe(true);

    const notices = sentEmails.slice(mailStart);
    expect(notices.length).toBeGreaterThanOrEqual(4);
    expect(notices.some((email) => email.to === admin.user.email || email.subject.includes("[Bunny Ops —"))).toBe(true);
    expect(notices.some((email) => email.subject.startsWith("[Bunny Ops —") && email.text.includes("https://playbunny.app/admin#escalations"))).toBe(true);
    expect(notices.some((email) => email.to === "raafaykal@gmail.com")).toBe(true);
  });

  it("lets admins list and update escalations", async () => {
    const admin = await adminAccount();
    const created = await request(app).post("/api/ops/assist").send({
      message: "Please escalate this partnership proposal to the owner.",
      category: "partnership",
      requestOwner: true,
      contactEmail: "press@example.com",
      contactName: "Press Desk",
    });
    expect(created.body.ticketId).toBeTruthy();

    const denied = await request(app).get("/api/admin/escalations");
    expect(denied.status).toBe(401);

    const listed = await request(app)
      .get("/api/admin/escalations?status=open&needsOwner=true")
      .set("Authorization", `Bearer ${admin.token}`);
    expect(listed.status).toBe(200);
    expect(listed.body.openCount).toBeGreaterThan(0);
    expect(listed.body.urgentCount).toBeGreaterThanOrEqual(0);
    expect(listed.body.escalations.some((item: { id: string }) => item.id === created.body.ticketId)).toBe(true);

    const reviewed = await request(app)
      .patch(`/api/admin/escalations/${created.body.ticketId}`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ status: "in_review", resolutionNote: "Owner is reviewing the proposal." });
    expect(reviewed.status).toBe(200);
    expect(reviewed.body.escalation.status).toBe("in_review");

    const resolved = await request(app)
      .patch(`/api/admin/escalations/${created.body.ticketId}`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ status: "resolved", resolutionNote: "Partnership noted." });
    expect(resolved.status).toBe(200);
    expect(resolved.body.escalation.status).toBe("resolved");
    expect(resolved.body.escalation.resolutionNote).toBe("Partnership noted.");
  });
});

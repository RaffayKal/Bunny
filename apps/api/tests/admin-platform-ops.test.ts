import { beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { execSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(fileURLToPath(import.meta.url));
process.env.DATABASE_URL = "file:./platform-ops.db";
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

describe("Platform operator tools", () => {
  beforeAll(async () => {
    execSync("npx prisma db push --skip-generate --accept-data-loss", {
      cwd: path.resolve(root, ".."),
      env: { ...process.env, DATABASE_URL: "file:./platform-ops.db" },
      stdio: "pipe",
    });
  });

  it("supports staff invites, tickets, appeals, and finance without exposing secrets", async () => {
    const owner = await signup("ops-owner@example.com", "Owner");
    await prisma.user.update({ where: { id: owner.user.id }, data: { isAdmin: true, staffRole: "owner" } });
    const member = await signup("ops-member@example.com", "Member");

    const invite = await request(app)
      .post("/api/admin/staff/invite")
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ email: `mod-${RUN}@example.com`, role: "moderator" });
    expect(invite.status).toBe(201);

    const ticket = await request(app)
      .post("/api/support/tickets")
      .set("Authorization", `Bearer ${member.token}`)
      .send({ subject: "Need help with a booking", message: "The helper has not arrived." });
    expect(ticket.status).toBe(201);

    await prisma.user.update({
      where: { id: member.user.id },
      data: { suspended: true, suspendedReason: "Review" },
    });
    const appealLogin = await request(app).post("/api/auth/signin").send({
      email: member.user.email,
      password: "password123",
    });
    expect(appealLogin.status).toBe(403);

    const finance = await request(app).get("/api/admin/finance?days=30").set("Authorization", `Bearer ${owner.token}`);
    expect(finance.status).toBe(200);
    expect(finance.body.fees).toBe(0);

    const integrations = await request(app).get("/api/admin/integrations").set("Authorization", `Bearer ${owner.token}`);
    expect(integrations.status).toBe(200);
    expect(JSON.stringify(integrations.body)).not.toMatch(/sk_|whsec_|re_/);

    const handoffs = await request(app).get("/api/admin/handoffs").set("Authorization", `Bearer ${owner.token}`);
    expect(handoffs.status).toBe(200);

    const health = await request(app).get("/api/admin/health").set("Authorization", `Bearer ${owner.token}`);
    expect(health.status).toBe(200);
    expect(Array.isArray(health.body.d1)).toBe(true);
    expect(typeof health.body.d1[0]?.page_count).toBe("number");
  });
});

import { afterEach, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { execSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type Stripe from "stripe";

const root = path.dirname(fileURLToPath(import.meta.url));
process.env.DATABASE_URL = "file:./qa-polish.db";
process.env.JWT_SECRET = "test-secret";
process.env.DEMO_MEMBERSHIP = "true";
process.env.STRIPE_SECRET_KEY = "";
process.env.EMAIL_PROVIDER = "console";
process.env.NODE_ENV = "test";
process.env.RATE_LIMIT_DISABLED = "true";

const { createApp } = await import("../src/app.ts");
const { prisma } = await import("../src/db.ts");
const { setStripeForTests } = await import("../src/lib/stripe.ts");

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

describe("Control Center QA polish", () => {
  beforeAll(async () => {
    execSync("npx prisma db push --skip-generate --accept-data-loss", {
      cwd: path.resolve(root, ".."),
      env: { ...process.env, DATABASE_URL: "file:./qa-polish.db" },
      stdio: "pipe",
    });
    await prisma.helperService.deleteMany();
  });

  afterEach(() => {
    setStripeForTests(undefined);
  });

  it("returns 400 when Stripe rejects chargeback evidence for an invalid dispute", async () => {
    const owner = await signup("qa-owner@example.com", "Owner");
    await prisma.user.update({ where: { id: owner.user.id }, data: { isAdmin: true, staffRole: "owner" } });
    const row = await prisma.chargebackCase.create({
      data: {
        paymentKind: "job",
        paymentId: "missing-payment",
        stripeDisputeId: "dp_invalid_closed",
        deadlineAt: new Date(Date.now() + 86400000),
      },
    });
    setStripeForTests({
      disputes: {
        update: async () => {
          throw new Error("No such dispute: dp_invalid_closed");
        },
      },
    } as unknown as Stripe);

    const res = await request(app)
      .post(`/api/admin/chargebacks/${row.id}/evidence`)
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ evidence: "Customer received the completed job." });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/Stripe rejected dispute evidence/i);
    const unchanged = await prisma.chargebackCase.findUnique({ where: { id: row.id } });
    expect(unchanged?.status).not.toBe("evidence_submitted");
  });

  it("counts and lists only services whose helper is offering", async () => {
    const owner = await signup("qa-services-owner@example.com", "Owner");
    await prisma.user.update({ where: { id: owner.user.id }, data: { isAdmin: true, staffRole: "owner", offerServices: false } });
    const helper = await signup("qa-offering-helper@example.com", "Offering Helper");
    const idle = await signup("qa-idle-helper@example.com", "Idle Helper");
    await prisma.user.update({ where: { id: helper.user.id }, data: { offerServices: true } });
    await prisma.user.update({ where: { id: idle.user.id }, data: { offerServices: false } });
    await prisma.helperService.create({
      data: { userId: helper.user.id, category: "Cleaning", categoryGroup: "Home & Repairs", title: "Offered clean", description: "Live offer", rateType: "hourly", rateAmount: 25 },
    });
    await prisma.helperService.create({
      data: { userId: idle.user.id, category: "Cleaning", categoryGroup: "Home & Repairs", title: "Idle leftover", description: "Toggle off", rateType: "hourly", rateAmount: 25 },
    });
    await prisma.helperService.create({
      data: { userId: owner.user.id, category: "Cleaning", categoryGroup: "Home & Repairs", title: "Owner leftover", description: "Owner not offering", rateType: "hourly", rateAmount: 25 },
    });

    const overview = await request(app).get("/api/admin/control/overview?range=all").set("Authorization", `Bearer ${owner.token}`);
    expect(overview.status).toBe(200);
    expect(overview.body.totals.services).toBe(1);

    const listed = await request(app).get("/api/admin/services?pageSize=40").set("Authorization", `Bearer ${owner.token}`);
    expect(listed.status).toBe(200);
    expect(listed.body.services.map((item: { title: string }) => item.title)).toEqual(["Offered clean"]);

    const all = await request(app).get("/api/admin/services?pageSize=40&offering=all").set("Authorization", `Bearer ${owner.token}`);
    expect(all.body.services.length).toBeGreaterThanOrEqual(3);
  });
});

import { afterAll, beforeAll, describe, expect, it } from "vitest";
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
const { setStripeForTests } = await import("../src/lib/stripe.ts");

const app = createApp();

const TINY_PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

async function signup(email: string, name: string) {
  const res = await request(app).post("/api/auth/signup").send({
    email,
    password: "password123",
    name,
    country: "US",
    city: "Austin",
    postalCode: "78704",
    agreedToTerms: true,
  });
  expect(res.status).toBe(201);
  return res.body as { token: string; user: { id: string; email: string; membershipActive?: boolean } };
}

describe("Bunny identity verification", () => {
  beforeAll(async () => {
    execSync("npx prisma db push --skip-generate --accept-data-loss", {
      cwd: path.resolve(root, ".."),
      env: { ...process.env, DATABASE_URL: "file:./test.db" },
      stdio: "pipe",
    });
  });

  afterAll(async () => {
    setStripeForTests(undefined);
    process.env.STRIPE_SECRET_KEY = "";
    await prisma.$disconnect();
  });

  it("verifies a free account with email and a live selfie", async () => {
    const member = await signup("selfie-email@example.com", "Selfie Email");
    const verified = await request(app)
      .post("/api/verification/selfie")
      .set("Authorization", `Bearer ${member.token}`)
      .send({
        contactMethod: "email",
        contactValue: member.user.email,
        selfieDataUrl: TINY_PNG,
      });
    expect(verified.status).toBe(200);
    expect(verified.body.verified).toBe(true);
    expect(verified.body.method).toBe("selfie");
    expect(verified.body.user.verifiedBadge).toBe(true);

    const stored = await prisma.user.findUniqueOrThrow({ where: { id: member.user.id } });
    expect(stored.verifiedBadge).toBe(true);
    expect(stored.stripeIdentitySessionId).toBe(`selfie_verified_${member.user.id}`);
    expect(stored.membershipStatus).toBe("none");
  });

  it("verifies a free account with phone and a live selfie", async () => {
    const member = await signup("selfie-phone@example.com", "Selfie Phone");
    const verified = await request(app)
      .post("/api/verification/selfie")
      .set("Authorization", `Bearer ${member.token}`)
      .send({
        contactMethod: "phone",
        contactValue: "+1 (512) 555-0199",
        selfieDataUrl: TINY_PNG,
      });
    expect(verified.status).toBe(200);
    expect(verified.body.verified).toBe(true);
    expect(verified.body.method).toBe("selfie");
    expect(verified.body.user.verifiedBadge).toBe(true);

    const stored = await prisma.user.findUniqueOrThrow({ where: { id: member.user.id } });
    expect(stored.verifiedBadge).toBe(true);
  });

  it("rejects invalid contact details and non-image selfies", async () => {
    const member = await signup("selfie-invalid@example.com", "Selfie Invalid");

    const badEmail = await request(app)
      .post("/api/verification/selfie")
      .set("Authorization", `Bearer ${member.token}`)
      .send({
        contactMethod: "email",
        contactValue: "not-an-email",
        selfieDataUrl: TINY_PNG,
      });
    expect(badEmail.status).toBe(400);
    expect(badEmail.body.error).toMatch(/email/i);

    const badPhone = await request(app)
      .post("/api/verification/selfie")
      .set("Authorization", `Bearer ${member.token}`)
      .send({
        contactMethod: "phone",
        contactValue: "12345",
        selfieDataUrl: TINY_PNG,
      });
    expect(badPhone.status).toBe(400);
    expect(badPhone.body.error).toMatch(/phone/i);

    const notImage = await request(app)
      .post("/api/verification/selfie")
      .set("Authorization", `Bearer ${member.token}`)
      .send({
        contactMethod: "email",
        contactValue: member.user.email,
        selfieDataUrl: "data:text/plain;base64,SGVsbG8=",
      });
    expect(notImage.status).toBe(400);
    expect(notImage.body.error).toMatch(/selfie|image/i);

    const emptySelfie = await request(app)
      .post("/api/verification/selfie")
      .set("Authorization", `Bearer ${member.token}`)
      .send({
        contactMethod: "email",
        contactValue: member.user.email,
        selfieDataUrl: "",
      });
    expect(emptySelfie.status).toBe(400);

    const stored = await prisma.user.findUniqueOrThrow({ where: { id: member.user.id } });
    expect(stored.verifiedBadge).toBe(false);
  });

  it("returns a clean 400 when Stripe Identity is unavailable", async () => {
    const member = await signup("stripe-identity-missing@example.com", "Stripe Missing");
    const unconfigured = await request(app)
      .post("/api/verification/stripe-identity")
      .set("Authorization", `Bearer ${member.token}`);
    expect(unconfigured.status).toBe(400);
    expect(unconfigured.body.error).toMatch(/Stripe Identity isn't enabled yet/);
    expect(unconfigured.body.error).toMatch(/Quick Selfie Verification/);
    expect(JSON.stringify(unconfigured.body)).not.toMatch(/Something went wrong/);

    const previousKey = process.env.STRIPE_SECRET_KEY;
    process.env.STRIPE_SECRET_KEY = "sk_test_identity";
    setStripeForTests({
      identity: {
        verificationSessions: {
          create: async () => {
            throw Object.assign(new Error("This account is not enabled for Identity"), {
              type: "StripeInvalidRequestError",
            });
          },
          retrieve: async () => {
            throw Object.assign(new Error("This account is not enabled for Identity"), {
              type: "StripeInvalidRequestError",
            });
          },
        },
      },
    } as never);
    try {
      const stripeError = await request(app)
        .post("/api/verification/stripe-identity")
        .set("Authorization", `Bearer ${member.token}`);
      expect(stripeError.status).toBe(400);
      expect(stripeError.body.error).toMatch(/Stripe Identity isn't enabled yet/);
      expect(stripeError.body.error).toMatch(/Quick Selfie Verification/);
      expect(stripeError.body.code).toBe("STRIPE_IDENTITY_UNAVAILABLE");
      expect(JSON.stringify(stripeError.body)).not.toMatch(/Something went wrong/);

      await prisma.user.update({
        where: { id: member.user.id },
        data: { stripeIdentitySessionId: "vs_test_unavailable" },
      });
      const syncError = await request(app)
        .post("/api/verification/stripe-identity/sync")
        .set("Authorization", `Bearer ${member.token}`);
      expect(syncError.status).toBe(400);
      expect(syncError.body.error).toMatch(/Stripe Identity isn't enabled yet/);
      expect(JSON.stringify(syncError.body)).not.toMatch(/Something went wrong/);
    } finally {
      setStripeForTests(undefined);
      process.env.STRIPE_SECRET_KEY = previousKey || "";
    }
  });

  it("does not auto-grant a background check badge in production when Checkr is off", async () => {
    const helper = await signup("bg-prod-helper@example.com", "Background Helper");
    await prisma.user.update({
      where: { id: helper.user.id },
      data: { offerServices: true },
    });

    const previousEnv = process.env.NODE_ENV;
    const previousDemo = process.env.DEMO_MEMBERSHIP;
    const previousCheckr = process.env.CHECKR_API_KEY;
    process.env.NODE_ENV = "production";
    process.env.DEMO_MEMBERSHIP = "false";
    delete process.env.CHECKR_API_KEY;
    try {
      const blocked = await request(app)
        .post("/api/verification/background-check")
        .set("Authorization", `Bearer ${helper.token}`);
      expect(blocked.status).toBe(400);
      expect(blocked.body.error).toBe("Background checks are not enabled yet.");
      const stored = await prisma.user.findUniqueOrThrow({ where: { id: helper.user.id } });
      expect(stored.backgroundCheckedBadge).toBe(false);
    } finally {
      process.env.NODE_ENV = previousEnv || "test";
      process.env.DEMO_MEMBERSHIP = previousDemo || "true";
      if (previousCheckr) process.env.CHECKR_API_KEY = previousCheckr;
      else delete process.env.CHECKR_API_KEY;
    }
  });

  it("still simulates a clear background check in test mode", async () => {
    const helper = await signup("bg-demo-helper@example.com", "Demo Background Helper");
    await prisma.user.update({
      where: { id: helper.user.id },
      data: { offerServices: true },
    });
    const started = await request(app)
      .post("/api/verification/background-check")
      .set("Authorization", `Bearer ${helper.token}`);
    expect(started.status).toBe(200);
    expect(started.body.simulated).toBe(true);
    expect(started.body.user.backgroundCheckedBadge).toBe(true);
  });
});

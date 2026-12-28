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

  it("stores a free-account email selfie as pending without granting a badge", async () => {
    const member = await signup("selfie-email@example.com", "Selfie Email");
    const submitted = await request(app)
      .post("/api/verification/selfie")
      .set("Authorization", `Bearer ${member.token}`)
      .send({
        contactMethod: "email",
        contactValue: member.user.email,
        selfieDataUrl: TINY_PNG,
      });
    expect(submitted.status).toBe(200);
    expect(submitted.body.verified).toBe(false);
    expect(submitted.body.status).toBe("pending");
    expect(submitted.body.submissionId).toBeTruthy();
    expect(submitted.body.message).toMatch(/pending admin review/i);
    expect(submitted.body.user.verifiedBadge).toBe(false);

    const stored = await prisma.user.findUniqueOrThrow({ where: { id: member.user.id } });
    expect(stored.verifiedBadge).toBe(false);
    expect(stored.stripeIdentitySessionId).toBeNull();
    expect(stored.membershipStatus).toBe("none");

    const submission = await prisma.verificationSubmission.findUniqueOrThrow({ where: { id: submitted.body.submissionId } });
    expect(submission.status).toBe("pending");
    expect(submission.userId).toBe(member.user.id);
    expect(submission.selfieUrl).toBeTruthy();
  });

  it("stores a free-account phone selfie as pending without granting a badge", async () => {
    const member = await signup("selfie-phone@example.com", "Selfie Phone");
    const submitted = await request(app)
      .post("/api/verification/selfie")
      .set("Authorization", `Bearer ${member.token}`)
      .send({
        contactMethod: "phone",
        contactValue: "+1 (512) 555-0199",
        selfieDataUrl: TINY_PNG,
      });
    expect(submitted.status).toBe(200);
    expect(submitted.body.verified).toBe(false);
    expect(submitted.body.status).toBe("pending");
    expect(submitted.body.user.verifiedBadge).toBe(false);

    const stored = await prisma.user.findUniqueOrThrow({ where: { id: member.user.id } });
    expect(stored.verifiedBadge).toBe(false);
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
    const previousKey = process.env.STRIPE_SECRET_KEY;
    const previousEnabled = process.env.STRIPE_IDENTITY_ENABLED;
    delete process.env.STRIPE_IDENTITY_ENABLED;
    process.env.STRIPE_SECRET_KEY = "sk_test_identity";
    let createdSessions = 0;
    setStripeForTests({
      identity: {
        verificationSessions: {
          create: async () => {
            createdSessions += 1;
            return {
              id: "vs_test_created",
              url: "https://verify.stripe.com/test",
              client_secret: "vs_secret_test",
            };
          },
          retrieve: async () => ({ status: "verified" }),
        },
      },
    } as never);
    try {
      const unconfigured = await request(app)
        .post("/api/verification/stripe-identity")
        .set("Authorization", `Bearer ${member.token}`);
      expect(unconfigured.status).toBe(400);
      expect(unconfigured.body.error).toMatch(/Stripe Identity isn't enabled yet/);
      expect(unconfigured.body.error).toMatch(/Quick Selfie Verification/);
      expect(unconfigured.body.code).toBe("STRIPE_IDENTITY_UNAVAILABLE");
      expect(JSON.stringify(unconfigured.body)).not.toMatch(/Something went wrong/);
      expect(createdSessions).toBe(0);

      const syncDisabled = await request(app)
        .post("/api/verification/stripe-identity/sync")
        .set("Authorization", `Bearer ${member.token}`);
      expect(syncDisabled.status).toBe(400);
      expect(syncDisabled.body.code).toBe("STRIPE_IDENTITY_UNAVAILABLE");
      expect(JSON.stringify(syncDisabled.body)).not.toMatch(/Something went wrong/);

      process.env.STRIPE_IDENTITY_ENABLED = "true";
      const created = await request(app)
        .post("/api/verification/stripe-identity")
        .set("Authorization", `Bearer ${member.token}`);
      expect(created.status).toBe(200);
      expect(created.body.sessionId).toBe("vs_test_created");
      expect(created.body.url).toBe("https://verify.stripe.com/test");
      expect(createdSessions).toBe(1);
    } finally {
      setStripeForTests(undefined);
      process.env.STRIPE_SECRET_KEY = previousKey || "";
      if (previousEnabled === undefined) delete process.env.STRIPE_IDENTITY_ENABLED;
      else process.env.STRIPE_IDENTITY_ENABLED = previousEnabled;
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

  it("lets an admin approve a pending selfie and grant the verified badge", async () => {
    const member = await signup("selfie-approve@example.com", "Selfie Approve");
    const admin = await signup("selfie-approve-admin@example.com", "Selfie Approve Admin");
    await prisma.user.update({ where: { id: admin.user.id }, data: { isAdmin: true } });

    const submitted = await request(app)
      .post("/api/verification/selfie")
      .set("Authorization", `Bearer ${member.token}`)
      .send({
        contactMethod: "email",
        contactValue: member.user.email,
        selfieDataUrl: TINY_PNG,
      });
    expect(submitted.status).toBe(200);
    expect(submitted.body.user.verifiedBadge).toBe(false);

    const listed = await request(app)
      .get("/api/admin/verifications")
      .set("Authorization", `Bearer ${admin.token}`);
    expect(listed.status).toBe(200);
    expect(listed.body.pendingCount).toBeGreaterThanOrEqual(1);
    const row = listed.body.submissions.find((item: { id: string }) => item.id === submitted.body.submissionId);
    expect(row.user.email).toBe(member.user.email);
    expect(row.selfieUrl).toBe(`/api/admin/verifications/${submitted.body.submissionId}/selfie`);
    expect(row.status).toBe("pending");

    const selfie = await request(app)
      .get(row.selfieUrl)
      .set("Authorization", `Bearer ${admin.token}`);
    expect(selfie.status).toBe(200);
    expect(String(selfie.headers["content-type"] || "")).toMatch(/image\//);

    const approved = await request(app)
      .post(`/api/admin/verifications/${submitted.body.submissionId}/approve`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({});
    expect(approved.status).toBe(200);
    expect(approved.body.submission.status).toBe("approved");
    expect(approved.body.submission.user.verifiedBadge).toBe(true);

    const stored = await prisma.user.findUniqueOrThrow({ where: { id: member.user.id } });
    expect(stored.verifiedBadge).toBe(true);
    const submission = await prisma.verificationSubmission.findUniqueOrThrow({ where: { id: submitted.body.submissionId } });
    expect(submission.status).toBe("approved");
    expect(submission.reviewedByUserId).toBe(admin.user.id);

    const status = await request(app)
      .get("/api/verification/status")
      .set("Authorization", `Bearer ${member.token}`);
    expect(status.body.verified).toBe(true);
    expect(status.body.status).toBe("approved");
  });

  it("lets an admin reject a pending selfie and keep the verified badge off", async () => {
    const member = await signup("selfie-reject@example.com", "Selfie Reject");
    const admin = await signup("selfie-reject-admin@example.com", "Selfie Reject Admin");
    await prisma.user.update({ where: { id: admin.user.id }, data: { isAdmin: true } });

    const submitted = await request(app)
      .post("/api/verification/selfie")
      .set("Authorization", `Bearer ${member.token}`)
      .send({
        contactMethod: "email",
        contactValue: member.user.email,
        selfieDataUrl: TINY_PNG,
      });
    expect(submitted.body.user.verifiedBadge).toBe(false);

    const rejected = await request(app)
      .post(`/api/admin/verifications/${submitted.body.submissionId}/reject`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ reason: "Selfie does not match the account holder" });
    expect(rejected.status).toBe(200);
    expect(rejected.body.submission.status).toBe("rejected");
    expect(rejected.body.submission.rejectionReason).toBe("Selfie does not match the account holder");
    expect(rejected.body.submission.user.verifiedBadge).toBe(false);

    const stored = await prisma.user.findUniqueOrThrow({ where: { id: member.user.id } });
    expect(stored.verifiedBadge).toBe(false);
    const submission = await prisma.verificationSubmission.findUniqueOrThrow({ where: { id: submitted.body.submissionId } });
    expect(submission.status).toBe("rejected");
    expect(submission.rejectionReason).toBe("Selfie does not match the account holder");

    const status = await request(app)
      .get("/api/verification/status")
      .set("Authorization", `Bearer ${member.token}`);
    expect(status.body.verified).toBe(false);
    expect(status.body.status).toBe("rejected");
    expect(status.body.rejectionReason).toBe("Selfie does not match the account holder");

    const resubmitted = await request(app)
      .post("/api/verification/selfie")
      .set("Authorization", `Bearer ${member.token}`)
      .send({
        contactMethod: "email",
        contactValue: member.user.email,
        selfieDataUrl: TINY_PNG,
      });
    expect(resubmitted.status).toBe(200);
    expect(resubmitted.body.status).toBe("pending");
    expect(resubmitted.body.user.verifiedBadge).toBe(false);
  });

  it("lets an admin reverse a rejection and grant the verified badge", async () => {
    const member = await signup("selfie-reverse-approve@example.com", "Selfie Reverse Approve");
    const admin = await signup("selfie-reverse-approve-admin@example.com", "Selfie Reverse Approve Admin");
    await prisma.user.update({ where: { id: admin.user.id }, data: { isAdmin: true } });

    const submitted = await request(app)
      .post("/api/verification/selfie")
      .set("Authorization", `Bearer ${member.token}`)
      .send({
        contactMethod: "email",
        contactValue: member.user.email,
        selfieDataUrl: TINY_PNG,
      });
    expect(submitted.status).toBe(200);

    const rejected = await request(app)
      .post(`/api/admin/verifications/${submitted.body.submissionId}/reject`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ reason: "Needs a clearer photo" });
    expect(rejected.status).toBe(200);
    expect(rejected.body.submission.status).toBe("rejected");
    expect(rejected.body.submission.user.verifiedBadge).toBe(false);

    const approved = await request(app)
      .post(`/api/admin/verifications/${submitted.body.submissionId}/approve`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({});
    expect(approved.status).toBe(200);
    expect(approved.body.submission.status).toBe("approved");
    expect(approved.body.submission.rejectionReason).toBeNull();
    expect(approved.body.submission.user.verifiedBadge).toBe(true);

    const stored = await prisma.user.findUniqueOrThrow({ where: { id: member.user.id } });
    expect(stored.verifiedBadge).toBe(true);
    const submission = await prisma.verificationSubmission.findUniqueOrThrow({ where: { id: submitted.body.submissionId } });
    expect(submission.status).toBe("approved");
    expect(submission.rejectionReason).toBe("");

    const status = await request(app)
      .get("/api/verification/status")
      .set("Authorization", `Bearer ${member.token}`);
    expect(status.body.verified).toBe(true);
    expect(status.body.status).toBe("approved");
  });

  it("lets an admin reverse an approval and revoke the verified badge", async () => {
    const member = await signup("selfie-reverse-reject@example.com", "Selfie Reverse Reject");
    const admin = await signup("selfie-reverse-reject-admin@example.com", "Selfie Reverse Reject Admin");
    await prisma.user.update({ where: { id: admin.user.id }, data: { isAdmin: true } });

    const submitted = await request(app)
      .post("/api/verification/selfie")
      .set("Authorization", `Bearer ${member.token}`)
      .send({
        contactMethod: "email",
        contactValue: member.user.email,
        selfieDataUrl: TINY_PNG,
      });
    expect(submitted.status).toBe(200);

    const approved = await request(app)
      .post(`/api/admin/verifications/${submitted.body.submissionId}/approve`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({});
    expect(approved.status).toBe(200);
    expect(approved.body.submission.user.verifiedBadge).toBe(true);

    const rejected = await request(app)
      .post(`/api/admin/verifications/${submitted.body.submissionId}/reject`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ reason: "Changed my mind after a closer look" });
    expect(rejected.status).toBe(200);
    expect(rejected.body.submission.status).toBe("rejected");
    expect(rejected.body.submission.rejectionReason).toBe("Changed my mind after a closer look");
    expect(rejected.body.submission.user.verifiedBadge).toBe(false);

    const stored = await prisma.user.findUniqueOrThrow({ where: { id: member.user.id } });
    expect(stored.verifiedBadge).toBe(false);
    const submission = await prisma.verificationSubmission.findUniqueOrThrow({ where: { id: submitted.body.submissionId } });
    expect(submission.status).toBe("rejected");

    const status = await request(app)
      .get("/api/verification/status")
      .set("Authorization", `Bearer ${member.token}`);
    expect(status.body.verified).toBe(false);
    expect(status.body.status).toBe("rejected");
    expect(status.body.rejectionReason).toBe("Changed my mind after a closer look");
  });

  it("lists revoked verification rows and lets an admin approve or reject them", async () => {
    const member = await signup("selfie-revoked@example.com", "Selfie Revoked");
    const admin = await signup("selfie-revoked-admin@example.com", "Selfie Revoked Admin");
    await prisma.user.update({ where: { id: admin.user.id }, data: { isAdmin: true } });

    const submitted = await request(app)
      .post("/api/verification/selfie")
      .set("Authorization", `Bearer ${member.token}`)
      .send({
        contactMethod: "email",
        contactValue: member.user.email,
        selfieDataUrl: TINY_PNG,
      });
    expect(submitted.status).toBe(200);

    await prisma.verificationSubmission.update({
      where: { id: submitted.body.submissionId },
      data: { status: "revoked", rejectionReason: "Badge revoked", reviewedByUserId: admin.user.id, reviewedAt: new Date() },
    });
    await prisma.user.update({ where: { id: member.user.id }, data: { verifiedBadge: false } });

    const listed = await request(app)
      .get("/api/admin/verifications")
      .set("Authorization", `Bearer ${admin.token}`);
    expect(listed.status).toBe(200);
    const row = listed.body.submissions.find((item: { id: string }) => item.id === submitted.body.submissionId);
    expect(row.status).toBe("revoked");
    expect(listed.body.rejectedCount).toBeGreaterThanOrEqual(1);

    const rejectedFilter = await request(app)
      .get("/api/admin/verifications?status=rejected")
      .set("Authorization", `Bearer ${admin.token}`);
    expect(rejectedFilter.status).toBe(200);
    expect(rejectedFilter.body.submissions.some((item: { id: string }) => item.id === submitted.body.submissionId)).toBe(true);

    const memberStatus = await request(app)
      .get("/api/verification/status")
      .set("Authorization", `Bearer ${member.token}`);
    expect(memberStatus.status).toBe(200);
    expect(memberStatus.body.verified).toBe(false);
    expect(memberStatus.body.status).toBe("rejected");
    expect(memberStatus.body.rejectionReason).toBe("Badge revoked");

    const approved = await request(app)
      .post(`/api/admin/verifications/${submitted.body.submissionId}/approve`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({});
    expect(approved.status).toBe(200);
    expect(approved.body.submission.status).toBe("approved");
    expect(approved.body.submission.user.verifiedBadge).toBe(true);

    await prisma.verificationSubmission.update({
      where: { id: submitted.body.submissionId },
      data: { status: "revoked", rejectionReason: "Badge revoked again" },
    });
    await prisma.user.update({ where: { id: member.user.id }, data: { verifiedBadge: false } });

    const rejected = await request(app)
      .post(`/api/admin/verifications/${submitted.body.submissionId}/reject`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ reason: "Still not a match" });
    expect(rejected.status).toBe(200);
    expect(rejected.body.submission.status).toBe("rejected");
    expect(rejected.body.submission.user.verifiedBadge).toBe(false);
  });

  it("blocks non-admins from the verification review queue", async () => {
    const member = await signup("selfie-no-admin@example.com", "Selfie No Admin");
    const submitted = await request(app)
      .post("/api/verification/selfie")
      .set("Authorization", `Bearer ${member.token}`)
      .send({
        contactMethod: "email",
        contactValue: member.user.email,
        selfieDataUrl: TINY_PNG,
      });
    expect(submitted.status).toBe(200);

    const listed = await request(app)
      .get("/api/admin/verifications")
      .set("Authorization", `Bearer ${member.token}`);
    expect(listed.status).toBe(403);

    const selfie = await request(app)
      .get(`/api/admin/verifications/${submitted.body.submissionId}/selfie`)
      .set("Authorization", `Bearer ${member.token}`);
    expect(selfie.status).toBe(403);

    const approved = await request(app)
      .post(`/api/admin/verifications/${submitted.body.submissionId}/approve`)
      .set("Authorization", `Bearer ${member.token}`)
      .send({});
    expect(approved.status).toBe(403);

    const rejected = await request(app)
      .post(`/api/admin/verifications/${submitted.body.submissionId}/reject`)
      .set("Authorization", `Bearer ${member.token}`)
      .send({ reason: "nope" });
    expect(rejected.status).toBe(403);

    const stored = await prisma.user.findUniqueOrThrow({ where: { id: member.user.id } });
    expect(stored.verifiedBadge).toBe(false);
  });

  it("still grants a verified badge from a Stripe Identity webhook", async () => {
    const member = await signup("stripe-identity-webhook@example.com", "Stripe Identity Webhook");
    await prisma.user.update({
      where: { id: member.user.id },
      data: { stripeIdentitySessionId: "vs_test_identity_webhook" },
    });

    const previousKey = process.env.STRIPE_SECRET_KEY;
    process.env.STRIPE_SECRET_KEY = "sk_test_identity_webhook";
    setStripeForTests({} as never);
    try {
      const webhook = await request(app)
        .post("/api/webhooks/stripe")
        .set("Content-Type", "application/json")
        .send({
          id: `evt_identity_${member.user.id}`,
          type: "identity.verification_session.verified",
          data: {
            object: {
              id: "vs_test_identity_webhook",
              status: "verified",
              metadata: { userId: member.user.id },
            },
          },
        });
      expect(webhook.status).toBe(200);
      const stored = await prisma.user.findUniqueOrThrow({ where: { id: member.user.id } });
      expect(stored.verifiedBadge).toBe(true);
    } finally {
      setStripeForTests(undefined);
      process.env.STRIPE_SECRET_KEY = previousKey || "";
    }
  });
});

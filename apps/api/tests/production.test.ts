import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { execSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { S3Client } from "@aws-sdk/client-s3";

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
const { sentEmails } = await import("../src/lib/email.ts");
const { shouldSeedDemoAccounts } = await import("../src/env.ts");
const { photoStorageBackend, setR2ClientForTests, storePhotoObject, readStoredPhoto, deleteStoredPhoto } = await import("../src/lib/storage.ts");
const { bindCloudflareRuntime, clearCloudflareRuntime } = await import("../src/runtime.ts");

const app = createApp();

function tokenFromEmail(subject: string) {
  const message = [...sentEmails].reverse().find((item) => item.subject === subject);
  const match = message?.text.match(/token=([a-f0-9]+)/);
  return match?.[1] || "";
}

describe("Bunny production readiness", () => {
  beforeAll(async () => {
    execSync("npx prisma db push --skip-generate --accept-data-loss", {
      cwd: path.resolve(root, ".."),
      env: { ...process.env, DATABASE_URL: "file:./test.db" },
      stdio: "pipe",
    });
  });

  afterAll(async () => {
    process.env.RATE_LIMIT_DISABLED = "true";
    process.env.NODE_ENV = "test";
    delete process.env.R2_ACCOUNT_ID;
    delete process.env.R2_ACCESS_KEY_ID;
    delete process.env.R2_SECRET_ACCESS_KEY;
    setR2ClientForTests(null);
    clearCloudflareRuntime();
    await prisma.$disconnect();
  });

  it("requires Terms agreement on signup", async () => {
    const res = await request(app).post("/api/auth/signup").send({
      email: "no-terms@example.com",
      password: "password123",
      name: "No Terms",
      country: "US",
      city: "Austin",
      postalCode: "78704",
    });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/Terms of Service/);
  });

  it("verifies email with an expiring token", async () => {
    sentEmails.length = 0;
    const signup = await request(app).post("/api/auth/signup").send({
      email: "verify-me@example.com",
      password: "password123",
      name: "Verify Me",
      country: "US",
      city: "Austin",
      postalCode: "78704",
      agreedToTerms: true,
    });
    expect(signup.status).toBe(201);
    const token = tokenFromEmail("Verify your Bunny email");
    expect(token.length).toBeGreaterThan(10);
    const verified = await request(app).post("/api/auth/verify-email").send({ token });
    expect(verified.status).toBe(200);
    expect(verified.body.user.emailVerified).toBe(true);
    const reused = await request(app).post("/api/auth/verify-email").send({ token });
    expect(reused.status).toBe(400);
  });

  it("resets a password with a single-use token", async () => {
    sentEmails.length = 0;
    await request(app).post("/api/auth/signup").send({
      email: "reset-me@example.com",
      password: "password123",
      name: "Reset Me",
      country: "US",
      city: "Austin",
      postalCode: "78704",
      agreedToTerms: true,
    });
    const forgot = await request(app).post("/api/auth/forgot-password").send({ email: "reset-me@example.com" });
    expect(forgot.status).toBe(200);
    const token = tokenFromEmail("Reset your Bunny password");
    expect(token.length).toBeGreaterThan(10);
    const reset = await request(app).post("/api/auth/reset-password").send({ token, password: "newpass123" });
    expect(reset.status).toBe(200);
    const oldLogin = await request(app).post("/api/auth/signin").send({ email: "reset-me@example.com", password: "password123" });
    expect(oldLogin.status).toBe(401);
    const newLogin = await request(app).post("/api/auth/signin").send({ email: "reset-me@example.com", password: "newpass123" });
    expect(newLogin.status).toBe(200);
    const reused = await request(app).post("/api/auth/reset-password").send({ token, password: "another123" });
    expect(reused.status).toBe(400);
  });

  it("does not seed demo accounts in production unless ALLOW_DEMO_SEED=true", () => {
    const previousEnv = process.env.NODE_ENV;
    const previousSeed = process.env.ALLOW_DEMO_SEED;
    process.env.NODE_ENV = "production";
    process.env.ALLOW_DEMO_SEED = "false";
    expect(shouldSeedDemoAccounts()).toBe(false);
    process.env.ALLOW_DEMO_SEED = "true";
    expect(shouldSeedDemoAccounts()).toBe(true);
    process.env.NODE_ENV = previousEnv;
    process.env.ALLOW_DEMO_SEED = previousSeed;
  });

  it("rate limits repeated sign-in attempts", async () => {
    process.env.RATE_LIMIT_DISABLED = "false";
    const limitedApp = createApp();
    let lastStatus = 0;
    for (let i = 0; i < 21; i += 1) {
      const res = await request(limitedApp).post("/api/auth/signin").send({
        email: "nobody@example.com",
        password: "wrong-password",
      });
      lastStatus = res.status;
    }
    expect(lastStatus).toBe(429);
    process.env.RATE_LIMIT_DISABLED = "true";
  });

  it("stores photos through the R2 adapter when credentials are configured", async () => {
    process.env.R2_ACCOUNT_ID = "d2c9f38385bd14fccee546272b6bb02d";
    process.env.R2_ACCESS_KEY_ID = "test-access";
    process.env.R2_SECRET_ACCESS_KEY = "test-secret";
    process.env.R2_BUCKET_NAME = "bunny-uploads";
    const objects = new Map<string, Buffer>();
    setR2ClientForTests({
      send: async (command: { input?: { Key?: string; Body?: Buffer }; constructor: { name: string } }) => {
        const key = command.input?.Key || "";
        if (command.constructor.name === "PutObjectCommand") {
          objects.set(key, Buffer.from(command.input?.Body || []));
          return {};
        }
        if (command.constructor.name === "GetObjectCommand") {
          const body = objects.get(key);
          return { Body: { transformToByteArray: async () => body } };
        }
        return {};
      },
    } as unknown as S3Client);
    expect(photoStorageBackend()).toBe("r2");
    const stored = await storePhotoObject({
      jobId: "job123",
      mimeType: "image/png",
      buffer: Buffer.from("fake-image-bytes-for-r2-adapter-test"),
    });
    expect(stored.startsWith("r2:photos/")).toBe(true);
    const read = await readStoredPhoto(stored);
    expect(read.toString()).toContain("fake-image-bytes");
    setR2ClientForTests(null);
    delete process.env.R2_ACCOUNT_ID;
    delete process.env.R2_ACCESS_KEY_ID;
    delete process.env.R2_SECRET_ACCESS_KEY;
    expect(photoStorageBackend()).toBe("disk");
  });

  it("stores photos through the native R2 binding without S3 keys", async () => {
    const objects = new Map<string, Buffer>();
    bindCloudflareRuntime({
      uploads: {
        put: async (key, value) => {
          objects.set(key, Buffer.from(value as Buffer));
        },
        get: async (key) => {
          const body = objects.get(key);
          if (!body) return null;
          return { arrayBuffer: async () => body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength) };
        },
        delete: async (key) => {
          objects.delete(key);
        },
      },
    });
    expect(photoStorageBackend()).toBe("r2");
    const stored = await storePhotoObject({
      jobId: "job-binding",
      mimeType: "image/png",
      buffer: Buffer.from("fake-image-bytes-for-r2-binding-test"),
    });
    expect(stored.startsWith("r2:photos/")).toBe(true);
    const read = await readStoredPhoto(stored);
    expect(read.toString()).toContain("fake-image-bytes-for-r2-binding-test");
    await deleteStoredPhoto(stored);
    clearCloudflareRuntime();
    expect(photoStorageBackend()).toBe("disk");
  });

  it("lets only admins list and manage uploaded photos", async () => {
    const hirer = await request(app).post("/api/auth/signup").send({
      email: "photo-hirer@example.com",
      password: "password123",
      name: "Photo Hirer",
      country: "US",
      city: "Austin",
      postalCode: "78704",
      agreedToTerms: true,
    });
    const helper = await request(app).post("/api/auth/signup").send({
      email: "photo-helper@example.com",
      password: "password123",
      name: "Photo Helper",
      country: "US",
      city: "Austin",
      postalCode: "78704",
      agreedToTerms: true,
    });
    await prisma.user.update({
      where: { id: helper.body.user.id },
      data: { offerServices: true, membershipStatus: "active", membershipExpiresAt: new Date(Date.now() + 86400000) },
    });
    await prisma.user.update({
      where: { id: hirer.body.user.id },
      data: { membershipStatus: "active", membershipExpiresAt: new Date(Date.now() + 86400000) },
    });
    await request(app).post("/api/payments/methods/demo").set("Authorization", `Bearer ${hirer.body.token}`).send({ type: "card" });
    await request(app).post("/api/payments/payouts/demo").set("Authorization", `Bearer ${helper.body.token}`).send({ bankNickname: "Demo" });
    await request(app)
      .patch("/api/users/me/services")
      .set("Authorization", `Bearer ${helper.body.token}`)
      .send({
        offerServices: true,
        services: [{ category: "Moving & Heavy Lifting", rateType: "hourly", rateAmount: 40, experience: "Moves" }],
      });
    const booking = await request(app)
      .post("/api/bookings")
      .set("Authorization", `Bearer ${hirer.body.token}`)
      .send({
        helperId: helper.body.user.id,
        category: "moving",
        description: "Need help moving a sofa for the photo gallery test.",
        city: "Austin",
        postalCode: "78704",
        hours: 2,
        agreedAmount: 80,
      });
    expect(booking.status).toBe(201);
    await request(app).post(`/api/jobs/${booking.body.job.id}/accept`).set("Authorization", `Bearer ${helper.body.token}`);
    const hirerView = await request(app).get(`/api/jobs/${booking.body.job.id}`).set("Authorization", `Bearer ${hirer.body.token}`);
    await request(app)
      .post(`/api/jobs/${booking.body.job.id}/check-in`)
      .set("Authorization", `Bearer ${helper.body.token}`)
      .send({ pin: hirerView.body.job.checkInPin });
    const proof = await request(app)
      .post(`/api/jobs/${booking.body.job.id}/proof`)
      .set("Authorization", `Bearer ${helper.body.token}`)
      .send({
        note: "Sofa moved and room cleared.",
        photos: ["data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="],
      });
    expect(proof.status).toBe(200);

    const blocked = await request(app).get("/api/admin/photos").set("Authorization", `Bearer ${hirer.body.token}`);
    expect(blocked.status).toBe(403);

    const admin = await prisma.user.create({
      data: {
        email: "photo-admin@example.com",
        passwordHash: "unused",
        name: "Photo Admin",
        isAdmin: true,
        emailVerified: true,
      },
    });
    const { signToken } = await import("../src/middleware/auth.ts");
    const adminToken = signToken(admin.id);
    const gallery = await request(app).get("/api/admin/photos").set("Authorization", `Bearer ${adminToken}`);
    expect(gallery.status).toBe(200);
    expect(gallery.body.photos.length).toBeGreaterThan(0);
    expect(gallery.body.photos[0].kindLabel).toBe("Completion Proof");
    const photoId = gallery.body.photos[0].id as string;
    const frozen = await request(app).post(`/api/admin/photos/${photoId}/freeze`).set("Authorization", `Bearer ${adminToken}`);
    expect(frozen.status).toBe(200);
    const removed = await request(app).delete(`/api/admin/photos/${photoId}`).set("Authorization", `Bearer ${adminToken}`);
    expect(removed.status).toBe(200);
    expect(removed.body.photo.hiddenFromUsers).toBe(true);
    const stillListed = await request(app).get("/api/admin/photos").set("Authorization", `Bearer ${adminToken}`);
    expect(stillListed.body.photos.some((photo: { id: string }) => photo.id === photoId)).toBe(true);
    const audit = await request(app).get("/api/admin/audit").set("Authorization", `Bearer ${adminToken}`);
    const actions = audit.body.logs.map((item: { action: string }) => item.action);
    expect(actions).toEqual(expect.arrayContaining(["freeze_payment_from_photo", "hide_photo"]));
  });

  it("keeps photos for 180 days, honors legal hold, and purges only expired unheld photos", async () => {
    const png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
    const hirer = await request(app).post("/api/auth/signup").send({
      email: "retain-hirer@example.com",
      password: "password123",
      name: "Retain Hirer",
      country: "US",
      city: "Austin",
      postalCode: "78704",
      agreedToTerms: true,
    });
    const helper = await request(app).post("/api/auth/signup").send({
      email: "retain-helper@example.com",
      password: "password123",
      name: "Retain Helper",
      country: "US",
      city: "Austin",
      postalCode: "78704",
      agreedToTerms: true,
    });
    await prisma.user.update({
      where: { id: helper.body.user.id },
      data: { offerServices: true, membershipStatus: "active", membershipExpiresAt: new Date(Date.now() + 86400000) },
    });
    await prisma.user.update({
      where: { id: hirer.body.user.id },
      data: { membershipStatus: "active", membershipExpiresAt: new Date(Date.now() + 86400000) },
    });
    await request(app).post("/api/payments/methods/demo").set("Authorization", `Bearer ${hirer.body.token}`).send({ type: "card" });
    await request(app).post("/api/payments/payouts/demo").set("Authorization", `Bearer ${helper.body.token}`).send({ bankNickname: "Demo" });
    await request(app)
      .patch("/api/users/me/services")
      .set("Authorization", `Bearer ${helper.body.token}`)
      .send({
        offerServices: true,
        services: [{ category: "Moving & Heavy Lifting", rateType: "hourly", rateAmount: 40, experience: "Moves" }],
      });
    const booking = await request(app)
      .post("/api/bookings")
      .set("Authorization", `Bearer ${hirer.body.token}`)
      .send({
        helperId: helper.body.user.id,
        category: "moving",
        description: "Need help moving a sofa for the photo retention test.",
        city: "Austin",
        postalCode: "78704",
        hours: 2,
        agreedAmount: 80,
      });
    expect(booking.status).toBe(201);
    await request(app).post(`/api/jobs/${booking.body.job.id}/accept`).set("Authorization", `Bearer ${helper.body.token}`);
    const hirerView = await request(app).get(`/api/jobs/${booking.body.job.id}`).set("Authorization", `Bearer ${hirer.body.token}`);
    await request(app)
      .post(`/api/jobs/${booking.body.job.id}/check-in`)
      .set("Authorization", `Bearer ${helper.body.token}`)
      .send({ pin: hirerView.body.job.checkInPin });
    const proof = await request(app)
      .post(`/api/jobs/${booking.body.job.id}/proof`)
      .set("Authorization", `Bearer ${helper.body.token}`)
      .send({ note: "Sofa moved for retention.", photos: [png] });
    expect(proof.status).toBe(200);

    const admin = await prisma.user.create({
      data: {
        email: "retain-admin@example.com",
        passwordHash: "unused",
        name: "Retain Admin",
        isAdmin: true,
        emailVerified: true,
      },
    });
    const { signToken } = await import("../src/middleware/auth.ts");
    const adminToken = signToken(admin.id);

    const settings = await request(app).get("/api/admin/settings").set("Authorization", `Bearer ${adminToken}`);
    expect(settings.body.settings.photoRetentionDays).toBe(180);

    const storedProof = await prisma.jobPhoto.findFirstOrThrow({ where: { jobId: booking.body.job.id, kind: "completion" } });
    expect(storedProof.legalHold).toBe(false);
    expect(storedProof.hiddenFromUsers).toBe(false);
    const retainedDays = Math.round((storedProof.retentionExpiresAt!.getTime() - storedProof.createdAt.getTime()) / 86400000);
    expect(retainedDays).toBe(180);

    const gallery = await request(app).get("/api/admin/photos").set("Authorization", `Bearer ${adminToken}`);
    const proofCard = gallery.body.photos.find((photo: { id: string }) => photo.id === storedProof.id);
    expect(proofCard.retentionExpiresAt.slice(0, 10)).toBe(storedProof.retentionExpiresAt!.toISOString().slice(0, 10));
    expect(proofCard.legalHold).toBe(false);

    const dispute = await request(app)
      .post(`/api/jobs/${booking.body.job.id}/dispute`)
      .set("Authorization", `Bearer ${hirer.body.token}`)
      .send({ reason: "incomplete_work", details: "The sofa is still in the hallway.", photos: [png] });
    expect(dispute.status).toBe(200);
    const heldPhotos = await prisma.jobPhoto.findMany({ where: { jobId: booking.body.job.id } });
    expect(heldPhotos.length).toBeGreaterThanOrEqual(2);
    expect(heldPhotos.every((photo) => photo.legalHold)).toBe(true);

    const heldGallery = await request(app).get("/api/admin/photos?filter=legal_hold").set("Authorization", `Bearer ${adminToken}`);
    expect(heldGallery.body.photos.some((photo: { id: string }) => photo.id === storedProof.id)).toBe(true);

    const hidden = await request(app).delete(`/api/admin/photos/${storedProof.id}`).set("Authorization", `Bearer ${adminToken}`);
    expect(hidden.status).toBe(200);
    const userJob = await request(app).get(`/api/jobs/${booking.body.job.id}`).set("Authorization", `Bearer ${hirer.body.token}`);
    expect(userJob.body.photos.some((photo: { id: string }) => photo.id === storedProof.id)).toBe(false);
    const userFile = await request(app).get(`/api/photos/${storedProof.id}`).set("Authorization", `Bearer ${hirer.body.token}`);
    expect(userFile.status).toBe(404);
    const adminFile = await request(app).get(`/api/photos/${storedProof.id}`).set("Authorization", `Bearer ${adminToken}`);
    expect(adminFile.status).toBe(200);

    const unexpiredPurge = await request(app).post(`/api/admin/photos/${storedProof.id}/purge`).set("Authorization", `Bearer ${adminToken}`);
    expect(unexpiredPurge.status).toBe(409);

    await prisma.jobPhoto.update({
      where: { id: storedProof.id },
      data: { retentionExpiresAt: new Date(Date.now() - 86400000) },
    });
    const heldPurge = await request(app).post(`/api/admin/photos/${storedProof.id}/purge`).set("Authorization", `Bearer ${adminToken}`);
    expect(heldPurge.status).toBe(409);
    expect(await prisma.jobPhoto.findUnique({ where: { id: storedProof.id } })).not.toBeNull();

    const bulkWhileHeld = await request(app).post("/api/admin/photos/purge-expired").set("Authorization", `Bearer ${adminToken}`);
    expect(bulkWhileHeld.status).toBe(200);
    expect(bulkWhileHeld.body.skippedLegalHold).toBeGreaterThanOrEqual(1);
    expect(await prisma.jobPhoto.findUnique({ where: { id: storedProof.id } })).not.toBeNull();

    const released = await request(app)
      .post(`/api/admin/photos/${storedProof.id}/legal-hold`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ legalHold: false, reason: "Chargeback window closed" });
    expect(released.status).toBe(200);
    expect(released.body.photo.legalHold).toBe(false);

    const expiredPurge = await request(app).post("/api/admin/photos/purge-expired").set("Authorization", `Bearer ${adminToken}`);
    expect(expiredPurge.status).toBe(200);
    expect(expiredPurge.body.purged).toBeGreaterThanOrEqual(1);
    expect(await prisma.jobPhoto.findUnique({ where: { id: storedProof.id } })).toBeNull();

    const remainingHeld = await prisma.jobPhoto.findFirst({ where: { jobId: booking.body.job.id, legalHold: true } });
    expect(remainingHeld).not.toBeNull();
    await prisma.jobPhoto.update({
      where: { id: remainingHeld!.id },
      data: { retentionExpiresAt: new Date(Date.now() - 86400000) },
    });
    const stillHeld = await request(app).post(`/api/admin/photos/${remainingHeld!.id}/purge`).set("Authorization", `Bearer ${adminToken}`);
    expect(stillHeld.status).toBe(409);

    const audit = await request(app).get("/api/admin/audit?pageSize=50").set("Authorization", `Bearer ${adminToken}`);
    const actions = audit.body.logs.map((item: { action: string }) => item.action);
    expect(actions).toEqual(expect.arrayContaining(["hide_photo", "release_photo_legal_hold", "purge_expired_photo"]));
  });

  it("falls back to web or test membership checkout when store billing is unconfigured", async () => {
    const member = await request(app).post("/api/auth/signup").send({
      email: "store-fallback@example.com",
      password: "password123",
      name: "Store Fallback",
      country: "US",
      city: "Austin",
      postalCode: "78704",
      agreedToTerms: true,
    });
    expect(member.status).toBe(201);
    const membership = await request(app).get("/api/membership").set("Authorization", `Bearer ${member.body.token}`);
    expect(membership.status).toBe(200);
    expect(membership.body.membership.storeBillingEnabled).toBe(false);
    expect(membership.body.membership.storeBillingProvider).toBe("fallback");
    expect(membership.body.membership.webCheckoutFallback).toBe(true);
    const paid = await request(app)
      .post("/api/membership/pay")
      .set("Authorization", `Bearer ${member.body.token}`)
      .send({ type: "card" });
    expect(paid.status).toBe(200);
    expect(paid.body.user.membershipStatus).toBe("active");
  });

  it("syncs store billing webhooks into active membership status", async () => {
    const member = await request(app).post("/api/auth/signup").send({
      email: "store-webhook@example.com",
      password: "password123",
      name: "Store Webhook",
      country: "US",
      city: "Austin",
      postalCode: "78704",
      agreedToTerms: true,
    });
    expect(member.status).toBe(201);
    const activated = await request(app)
      .post("/api/webhooks/store-billing")
      .send({
        event: {
          type: "INITIAL_PURCHASE",
          app_user_id: member.body.user.id,
          product_id: "bunny_membership_monthly",
          store: "APP_STORE",
          expiration_at_ms: Date.now() + 30 * 86400000,
          transaction_id: "txn_store_1",
        },
      });
    expect(activated.status).toBe(200);
    expect(activated.body.membershipStatus).toBe("active");
    const current = await request(app).get("/api/membership").set("Authorization", `Bearer ${member.body.token}`);
    expect(current.body.membership.active).toBe(true);
    expect(current.body.membership.source).toBe("store");

    const expired = await request(app)
      .post("/api/webhooks/store-billing")
      .send({
        event: {
          type: "EXPIRATION",
          app_user_id: member.body.user.id,
          store: "PLAY_STORE",
        },
      });
    expect(expired.status).toBe(200);
    expect(expired.body.membershipStatus).toBe("canceled");
  });

  it("simulates an optional background check and lets admin control the badge", async () => {
    const helper = await request(app).post("/api/auth/signup").send({
      email: "checkr-helper@example.com",
      password: "password123",
      name: "Checkr Helper",
      country: "US",
      city: "Austin",
      postalCode: "78704",
      agreedToTerms: true,
    });
    expect(helper.status).toBe(201);
    await prisma.user.update({
      where: { id: helper.body.user.id },
      data: { offerServices: true },
    });
    const started = await request(app)
      .post("/api/verification/background-check")
      .set("Authorization", `Bearer ${helper.body.token}`);
    expect(started.status).toBe(200);
    expect(started.body.simulated).toBe(true);
    expect(started.body.backgroundChecked).toBe(true);
    expect(started.body.user.backgroundCheckedBadge).toBe(true);

    const publicProfile = await request(app).get(`/api/users/${helper.body.user.id}`);
    expect(publicProfile.status).toBe(200);
    expect(publicProfile.body.user.backgroundCheckedBadge).toBe(true);

    const admin = await prisma.user.create({
      data: {
        email: "checkr-admin@example.com",
        passwordHash: "unused",
        name: "Checkr Admin",
        isAdmin: true,
        emailVerified: true,
      },
    });
    const { signToken } = await import("../src/middleware/auth.ts");
    const adminToken = signToken(admin.id);
    const removed = await request(app)
      .post(`/api/admin/users/${helper.body.user.id}/background-checked`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ backgroundChecked: false });
    expect(removed.status).toBe(200);
    expect(removed.body.user.backgroundCheckedBadge).toBe(false);

    const restored = await request(app)
      .post(`/api/admin/users/${helper.body.user.id}/background-checked`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ backgroundChecked: true });
    expect(restored.status).toBe(200);
    expect(restored.body.user.backgroundCheckedBadge).toBe(true);
  });

  it("keeps Checkr background checks worker-only", async () => {
    const hirer = await request(app).post("/api/auth/signup").send({
      email: "checkr-hirer@example.com",
      password: "password123",
      name: "Checkr Hirer",
      country: "US",
      city: "Austin",
      postalCode: "78704",
      agreedToTerms: true,
    });
    expect(hirer.status).toBe(201);
    const blocked = await request(app)
      .post("/api/verification/background-check")
      .set("Authorization", `Bearer ${hirer.body.token}`);
    expect(blocked.status).toBe(403);
    expect(blocked.body.error).toMatch(/workers only/);

    const helper = await request(app).post("/api/auth/signup").send({
      email: "checkr-worker-only@example.com",
      password: "password123",
      name: "Checkr Worker",
      country: "US",
      city: "Austin",
      postalCode: "78704",
      agreedToTerms: true,
    });
    await prisma.user.update({
      where: { id: helper.body.user.id },
      data: { offerServices: true },
    });
    const started = await request(app)
      .post("/api/verification/background-check")
      .set("Authorization", `Bearer ${helper.body.token}`);
    expect(started.status).toBe(200);
    expect(started.body.user.backgroundCheckedBadge).toBe(true);
  });

  it("creates the account even when Resend is not configured", async () => {
    const previousProvider = process.env.EMAIL_PROVIDER;
    const previousKey = process.env.RESEND_API_KEY;
    process.env.EMAIL_PROVIDER = "resend";
    delete process.env.RESEND_API_KEY;
    try {
      const signup = await request(app).post("/api/auth/signup").send({
        email: "resend-missing@example.com",
        password: "password123",
        name: "Resend Missing",
        country: "US",
        city: "Austin",
        postalCode: "78704",
        agreedToTerms: true,
      });
      expect(signup.status).toBe(201);
      expect(signup.body.user.email).toBe("resend-missing@example.com");
    } finally {
      process.env.EMAIL_PROVIDER = previousProvider || "console";
      if (previousKey) process.env.RESEND_API_KEY = previousKey;
      else delete process.env.RESEND_API_KEY;
    }
  });

  it("rejects unsigned Stripe webhooks in production and unpaid checkout sessions", async () => {
    const previousKey = process.env.STRIPE_SECRET_KEY;
    const previousSecret = process.env.STRIPE_WEBHOOK_SECRET;
    const previousEnv = process.env.NODE_ENV;
    process.env.STRIPE_SECRET_KEY = "sk_test_dummy";
    delete process.env.STRIPE_WEBHOOK_SECRET;
    process.env.NODE_ENV = "production";
    try {
      const unsigned = await request(app)
        .post("/api/webhooks/stripe")
        .set("Content-Type", "application/json")
        .send(JSON.stringify({
          id: "evt_unsigned_prod",
          type: "checkout.session.completed",
          data: { object: { id: "cs_unsigned", status: "complete", payment_status: "paid", mode: "subscription" } },
        }));
      expect(unsigned.status).toBe(400);
      expect(unsigned.body.error).toMatch(/secret is not configured/);
    } finally {
      process.env.NODE_ENV = previousEnv || "test";
      process.env.STRIPE_SECRET_KEY = previousKey || "";
      if (previousSecret) process.env.STRIPE_WEBHOOK_SECRET = previousSecret;
      else delete process.env.STRIPE_WEBHOOK_SECRET;
    }

    process.env.STRIPE_SECRET_KEY = "sk_test_dummy";
    try {
      const unpaid = await request(app)
        .post("/api/webhooks/stripe")
        .set("Content-Type", "application/json")
        .send(JSON.stringify({
          id: "evt_unpaid_checkout",
          type: "checkout.session.completed",
          data: {
            object: {
              id: "cs_unpaid",
              status: "complete",
              payment_status: "unpaid",
              mode: "subscription",
              metadata: { userId: "missing-user" },
            },
          },
        }));
      expect(unpaid.status).toBe(400);
      expect(unpaid.body.error).toMatch(/not paid/);
    } finally {
      process.env.STRIPE_SECRET_KEY = previousKey || "";
    }
  });

  it("dedupes Stripe membership payments across checkout and invoice events", async () => {
    const { activatePaidMembership, checkoutSessionIsPaid } = await import("../src/lib/membership.ts");
    expect(checkoutSessionIsPaid({ payment_status: "paid" })).toBe(true);
    expect(checkoutSessionIsPaid({ payment_status: "no_payment_required" })).toBe(true);
    expect(checkoutSessionIsPaid({ payment_status: "unpaid" })).toBe(false);

    const member = await prisma.user.create({
      data: {
        email: "stripe-idempotent@example.com",
        passwordHash: "unused",
        name: "Stripe Idempotent",
        emailVerified: true,
      },
    });
    const before = await prisma.membershipPayment.aggregate({
      where: { userId: member.id, status: "approved" },
      _sum: { amount: true },
      _count: true,
    });

    await activatePaidMembership({
      userId: member.id,
      source: "stripe",
      methodLabel: "Stripe Checkout",
      stripeSessionId: "cs_idempotent_1",
    });
    await activatePaidMembership({
      userId: member.id,
      source: "stripe",
      methodLabel: "Stripe subscription",
      stripeInvoiceId: "in_idempotent_1",
    });
    await activatePaidMembership({
      userId: member.id,
      source: "stripe",
      methodLabel: "Stripe subscription",
      stripeInvoiceId: "in_idempotent_1",
    });
    await activatePaidMembership({
      userId: member.id,
      source: "stripe",
      methodLabel: "Stripe subscription",
      recordPayment: false,
    });

    const afterCheckoutFirst = await prisma.membershipPayment.findMany({ where: { userId: member.id } });
    expect(afterCheckoutFirst).toHaveLength((before._count || 0) + 1);
    expect(afterCheckoutFirst[0].stripeSessionId).toBe("cs_idempotent_1");
    expect(afterCheckoutFirst[0].stripeInvoiceId).toBe("in_idempotent_1");

    const invoiceFirstUser = await prisma.user.create({
      data: {
        email: "stripe-invoice-first@example.com",
        passwordHash: "unused",
        name: "Stripe Invoice First",
        emailVerified: true,
      },
    });
    await activatePaidMembership({
      userId: invoiceFirstUser.id,
      source: "stripe",
      methodLabel: "Stripe subscription",
      stripeInvoiceId: "in_idempotent_2",
    });
    await activatePaidMembership({
      userId: invoiceFirstUser.id,
      source: "stripe",
      methodLabel: "Stripe Checkout",
      stripeSessionId: "cs_idempotent_2",
    });
    const invoiceFirstPayments = await prisma.membershipPayment.findMany({ where: { userId: invoiceFirstUser.id } });
    expect(invoiceFirstPayments).toHaveLength(1);
    expect(invoiceFirstPayments[0].stripeInvoiceId).toBe("in_idempotent_2");
    expect(invoiceFirstPayments[0].stripeSessionId).toBe("cs_idempotent_2");

    const vault = await prisma.membershipPayment.aggregate({
      where: { userId: { in: [member.id, invoiceFirstUser.id] }, status: "approved" },
      _sum: { amount: true },
    });
    expect(vault._sum.amount).toBe(1.98);
  });
});

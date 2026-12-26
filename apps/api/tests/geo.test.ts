import { beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { execSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { haversineMiles } from "@bunny/shared";

const root = path.dirname(fileURLToPath(import.meta.url));
process.env.DATABASE_URL = "file:./test-geo.db";
process.env.JWT_SECRET = "test-secret";
process.env.DEMO_MEMBERSHIP = "true";
process.env.STRIPE_SECRET_KEY = "";
process.env.EMAIL_PROVIDER = "console";
process.env.NODE_ENV = "test";
process.env.RATE_LIMIT_DISABLED = "true";

const { createApp } = await import("../src/app.ts");
const { prisma } = await import("../src/db.ts");
const { enableDatingForTests } = await import("./helpers.ts");

const app = createApp();

async function signup(email: string, name: string, city = "Austin") {
  const res = await request(app).post("/api/auth/signup").send({
    email,
    password: "password123",
    name,
    city,
    country: "US",
    postalCode: "78704",
    agreedToTerms: true,
  });
  expect(res.status).toBe(201);
  await request(app)
    .post("/api/dating/age-verify")
    .set("Authorization", `Bearer ${res.body.token}`)
    .send({ dateOfBirth: "1994-06-15", confirm18: true });
  return res.body as { token: string; user: { id: string } };
}

function assertNoRawCoordinates(payload: unknown) {
  const json = JSON.stringify(payload);
  expect(json).not.toMatch(/"latitude"/);
  expect(json).not.toMatch(/"longitude"/);
}

describe("geolocation distance discovery", () => {
  beforeAll(async () => {
    execSync("npx prisma db push --skip-generate --accept-data-loss", {
      cwd: path.resolve(root, ".."),
      env: { ...process.env, DATABASE_URL: "file:./test-geo.db" },
      stdio: "pipe",
    });
    await prisma.job.deleteMany();
    await prisma.marketplaceListing.deleteMany();
    await prisma.datingProfile.deleteMany();
    await prisma.user.deleteMany();
    await enableDatingForTests();
  });

  it("sorts closest first, filters by radius, hides raw coordinates, and falls back without lat/lng", async () => {
    const austin = { latitude: 30.2672, longitude: -97.7431 };
    const nearby = { latitude: 30.2849, longitude: -97.7341 };
    const dallas = { latitude: 32.7767, longitude: -96.797 };
    expect(haversineMiles(austin, nearby)).toBeLessThan(5);
    expect(haversineMiles(austin, dallas)).toBeGreaterThan(150);

    const hirer = await signup("geo-hirer@example.com", "Geo Hirer");
    const nearHelper = await signup("geo-near@example.com", "Near Helper");
    const farHelper = await signup("geo-far@example.com", "Far Helper", "Dallas");

    await request(app)
      .patch("/api/users/me")
      .set("Authorization", `Bearer ${hirer.token}`)
      .send(austin);
    await request(app)
      .patch("/api/users/me")
      .set("Authorization", `Bearer ${nearHelper.token}`)
      .send(nearby);
    await request(app)
      .patch("/api/users/me")
      .set("Authorization", `Bearer ${farHelper.token}`)
      .send(dallas);

    const nearJob = await request(app)
      .post("/api/custom-requests")
      .set("Authorization", `Bearer ${nearHelper.token}`)
      .send({
        title: "Nearby shelf install",
        description: "Need help installing two floating shelves this weekend.",
        country: "US",
        city: "Austin",
        postalCode: "78704",
        budgetType: "flat",
        budgetAmount: 60,
        ...nearby,
      });
    expect(nearJob.status).toBe(201);
    assertNoRawCoordinates(nearJob.body);

    const farJob = await request(app)
      .post("/api/custom-requests")
      .set("Authorization", `Bearer ${farHelper.token}`)
      .send({
        title: "Dallas furniture move",
        description: "Need help moving a sofa across Dallas this weekend.",
        country: "US",
        city: "Dallas",
        postalCode: "75201",
        budgetType: "flat",
        budgetAmount: 80,
        ...dallas,
      });
    expect(farJob.status).toBe(201);

    const unlocated = await signup("geo-unlocated@example.com", "Unlocated Hirer", "Houston");
    const noCoordJob = await request(app)
      .post("/api/jobs")
      .set("Authorization", `Bearer ${unlocated.token}`)
      .send({
        title: "Unlocated packing help",
        description: "Need packing help with no precise pin attached.",
        country: "US",
        city: "Houston",
        postalCode: "77002",
        budgetType: "flat",
        budgetAmount: 40,
      });
    expect(noCoordJob.status).toBe(201);

    const fallback = await request(app).get("/api/jobs/board");
    expect(fallback.status).toBe(200);
    expect(fallback.body.jobs.length).toBeGreaterThanOrEqual(3);
    expect(fallback.body.jobs.every((job: { distanceMiles?: number | null }) => job.distanceMiles == null)).toBe(true);
    assertNoRawCoordinates(fallback.body);

    const closest = await request(app).get(`/api/jobs/board?lat=${austin.latitude}&lng=${austin.longitude}`);
    expect(closest.status).toBe(200);
    assertNoRawCoordinates(closest.body);
    const ranked = closest.body.jobs.filter((job: { distanceMiles?: number | null }) => job.distanceMiles != null);
    expect(ranked[0].id).toBe(nearJob.body.request.id);
    expect(ranked[0].distanceMiles).toBeLessThan(ranked[1].distanceMiles);
    const houston = closest.body.jobs.find((job: { id: string }) => job.id === noCoordJob.body.job.id);
    expect(houston.distanceMiles).toBeGreaterThan(100);

    const radius = await request(app).get(`/api/jobs/board?lat=${austin.latitude}&lng=${austin.longitude}&radiusMiles=25`);
    expect(radius.status).toBe(200);
    expect(radius.body.jobs.some((job: { id: string }) => job.id === nearJob.body.request.id)).toBe(true);
    expect(radius.body.jobs.some((job: { id: string }) => job.id === farJob.body.request.id)).toBe(false);
    expect(radius.body.jobs.some((job: { id: string }) => job.id === noCoordJob.body.job.id)).toBe(false);

    const helpers = await request(app).get(`/api/helpers?lat=${austin.latitude}&lng=${austin.longitude}`);
    expect(helpers.status).toBe(200);
    assertNoRawCoordinates(helpers.body);

    const invalid = await request(app).get("/api/jobs/board?lat=120&lng=-97");
    expect(invalid.status).toBe(400);
  });

  it("saves precise location and clears latitude and longitude when location is turned off", async () => {
    const austin = { latitude: 30.2672, longitude: -97.7431 };
    const member = await signup("geo-toggle@example.com", "Geo Toggle");

    const saved = await request(app)
      .patch("/api/users/me/location")
      .set("Authorization", `Bearer ${member.token}`)
      .send({ ...austin, enabled: true });
    expect(saved.status).toBe(200);
    expect(saved.body.enabled).toBe(true);
    expect(saved.body.latitude).toBeCloseTo(austin.latitude);
    expect(saved.body.longitude).toBeCloseTo(austin.longitude);

    const stored = await prisma.user.findUniqueOrThrow({ where: { id: member.user.id } });
    expect(stored.latitude).toBeCloseTo(austin.latitude);
    expect(stored.longitude).toBeCloseTo(austin.longitude);

    const self = await request(app)
      .get("/api/users/me/location")
      .set("Authorization", `Bearer ${member.token}`);
    expect(self.status).toBe(200);
    expect(self.body.enabled).toBe(true);

    const publicProfile = await request(app).get(`/api/users/${member.user.id}`);
    expect(publicProfile.status).toBe(200);
    assertNoRawCoordinates(publicProfile.body);

    const cleared = await request(app)
      .patch("/api/users/me/location")
      .set("Authorization", `Bearer ${member.token}`)
      .send({ latitude: null, longitude: null, enabled: false });
    expect(cleared.status).toBe(200);
    expect(cleared.body).toEqual({ latitude: null, longitude: null, enabled: false });

    const after = await prisma.user.findUniqueOrThrow({ where: { id: member.user.id } });
    expect(after.latitude).toBeNull();
    expect(after.longitude).toBeNull();

    const session = await request(app).get("/api/auth/me").set("Authorization", `Bearer ${member.token}`);
    expect(session.status).toBe(200);
    assertNoRawCoordinates(session.body);
  });
});

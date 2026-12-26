import { beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { execSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { disableDatingForTests, enableDatingForTests, pauseDatingForTests, resumeDatingForTests } from "./helpers.ts";

const root = path.dirname(fileURLToPath(import.meta.url));
process.env.DATABASE_URL = "file:./test-dating-toggle.db";
process.env.JWT_SECRET = "test-secret";
process.env.DEMO_MEMBERSHIP = "true";
process.env.STRIPE_SECRET_KEY = "";
process.env.EMAIL_PROVIDER = "console";
process.env.NODE_ENV = "test";
process.env.RATE_LIMIT_DISABLED = "true";

const { createApp } = await import("../src/app.ts");
const { prisma } = await import("../src/db.ts");
const { getDatingEnabled, getPublicSettings, SETTING_KEYS } = await import("../src/lib/settings.ts");

const app = createApp();

describe("Dating Phase 3 visibility and pause controls", () => {
  beforeAll(async () => {
    execSync("npx prisma db push --skip-generate --accept-data-loss", {
      cwd: path.resolve(root, ".."),
      env: { ...process.env, DATABASE_URL: "file:./test-dating-toggle.db" },
      stdio: "pipe",
    });
    await prisma.appSetting.deleteMany();
    await prisma.appSetting.create({ data: { key: SETTING_KEYS.datingEnabled, value: "false" } });
    await prisma.appSetting.create({ data: { key: "datingPhase1Hidden", value: "true" } });
  });

  it("turns Dating on once for Phase 3 even if a Phase 1 database hid it", async () => {
    const { ensurePlatformDefaults } = await import("../src/lib/settings.ts");
    await ensurePlatformDefaults();
    expect(await getDatingEnabled()).toBe(true);
    const phase3 = await prisma.appSetting.findUnique({ where: { key: "datingPhase3Live" } });
    expect(phase3?.value).toBe("true");
  });

  it("defaults datingEnabled to true for Phase 3 and serves /api/dating", async () => {
    expect(await getDatingEnabled()).toBe(true);

    const meta = await request(app).get("/api/meta");
    expect(meta.status).toBe(200);
    expect(meta.body.datingEnabled).toBe(true);
    expect(meta.body.datingActive).toBe(true);

    const settings = await getPublicSettings();
    expect(settings.datingEnabled).toBe(true);

    const stored = await prisma.appSetting.findUnique({ where: { key: SETTING_KEYS.datingEnabled } });
    expect(stored?.value).toBe("true");

    const visible = await request(app).get("/api/dating");
    expect(visible.body.error).not.toBe("Dating is not currently available");
  });

  it("lets an admin hide Dating and then show it again", async () => {
    await enableDatingForTests();

    const meta = await request(app).get("/api/meta");
    expect(meta.body.datingEnabled).toBe(true);

    const signup = await request(app).post("/api/auth/signup").send({
      email: `dating-toggle-${Date.now()}@example.com`,
      password: "password123",
      name: "Toggle Dater",
      city: "Austin",
      country: "US",
      postalCode: "78704",
      agreedToTerms: true,
    });
    expect(signup.status).toBe(201);

    const verified = await request(app)
      .post("/api/dating/age-verify")
      .set("Authorization", `Bearer ${signup.body.token}`)
      .send({ dateOfBirth: "1994-06-15", confirm18: true });
    expect(verified.status).toBe(200);

    const browse = await request(app).get("/api/dating").set("Authorization", `Bearer ${signup.body.token}`);
    expect(browse.status).toBe(200);
    expect(Array.isArray(browse.body.profiles)).toBe(true);

    await disableDatingForTests();
    const hiddenAgain = await request(app).get("/api/dating").set("Authorization", `Bearer ${signup.body.token}`);
    expect(hiddenAgain.status).toBe(404);
    expect(hiddenAgain.body.error).toBe("Dating is not currently available");
  });

  it("pauses new Dating profiles, likes, and matches without hiding Dating", async () => {
    await enableDatingForTests();
    await pauseDatingForTests();

    const meta = await request(app).get("/api/meta");
    expect(meta.body.datingEnabled).toBe(true);
    expect(meta.body.datingActive).toBe(false);

    const signup = await request(app).post("/api/auth/signup").send({
      email: `dating-pause-${Date.now()}@example.com`,
      password: "password123",
      name: "Paused Dater",
      city: "Austin",
      country: "US",
      postalCode: "78704",
      agreedToTerms: true,
    });
    expect(signup.status).toBe(201);
    await request(app)
      .post("/api/dating/age-verify")
      .set("Authorization", `Bearer ${signup.body.token}`)
      .send({ dateOfBirth: "1994-06-15", confirm18: true });

    const browse = await request(app).get("/api/dating").set("Authorization", `Bearer ${signup.body.token}`);
    expect(browse.status).toBe(200);

    const blockedProfile = await request(app)
      .put("/api/dating/me")
      .set("Authorization", `Bearer ${signup.body.token}`)
      .send({
        bio: "Looking for a strictly non-sexual coffee meetup and easy conversation.",
        age: 29,
        interests: ["Coffee"],
        intentTags: ["Coffee / Casual Date"],
        lookingFor: "Casual dating meetups",
        promptQuestion: "A perfect Sunday looks like",
        promptAnswer: "Coffee and a walk.",
        country: "US",
        city: "Austin",
        county: "Travis County",
      });
    expect(blockedProfile.status).toBe(503);
    expect(blockedProfile.body.code).toBe("DATING_PAUSED");

    const blockedLike = await request(app)
      .post("/api/dating/someone/interested")
      .set("Authorization", `Bearer ${signup.body.token}`)
      .send({});
    expect(blockedLike.status).toBe(503);
    expect(blockedLike.body.code).toBe("DATING_PAUSED");

    await resumeDatingForTests();
    const metaLive = await request(app).get("/api/meta");
    expect(metaLive.body.datingActive).toBe(true);
  });
});

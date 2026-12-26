import { beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { execSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { disableDatingForTests, enableDatingForTests } from "./helpers.ts";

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

describe("Dating Phase 1 feature toggle", () => {
  beforeAll(async () => {
    execSync("npx prisma db push --skip-generate --accept-data-loss", {
      cwd: path.resolve(root, ".."),
      env: { ...process.env, DATABASE_URL: "file:./test-dating-toggle.db" },
      stdio: "pipe",
    });
    await prisma.appSetting.deleteMany();
  });

  it("defaults datingEnabled to false and hides /api/dating", async () => {
    expect(await getDatingEnabled()).toBe(false);

    const meta = await request(app).get("/api/meta");
    expect(meta.status).toBe(200);
    expect(meta.body.datingEnabled).toBe(false);

    const settings = await getPublicSettings();
    expect(settings.datingEnabled).toBe(false);

    const stored = await prisma.appSetting.findUnique({ where: { key: SETTING_KEYS.datingEnabled } });
    expect(stored?.value).toBe("false");

    const hidden = await request(app).get("/api/dating");
    expect(hidden.status).toBe(404);
    expect(hidden.body).toEqual({ error: "Dating is not currently available" });

    const hiddenWrite = await request(app).post("/api/dating/age-verify").send({ dateOfBirth: "1994-06-15", confirm18: true });
    expect(hiddenWrite.status).toBe(404);
    expect(hiddenWrite.body.error).toBe("Dating is not currently available");
  });

  it("serves Dating normally after an admin turns datingEnabled on", async () => {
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
});

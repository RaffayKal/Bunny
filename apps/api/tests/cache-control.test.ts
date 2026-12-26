import { beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { execSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(fileURLToPath(import.meta.url));
process.env.DATABASE_URL = "file:./test-cache-control.db";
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

function expectNoStore(header: string | undefined) {
  expect(header || "").toContain("no-store");
  expect(header || "").toContain("no-cache");
  expect(header || "").toContain("must-revalidate");
}

describe("dynamic API cache headers", () => {
  beforeAll(async () => {
    execSync("npx prisma db push --skip-generate --accept-data-loss", {
      cwd: path.resolve(root, ".."),
      env: { ...process.env, DATABASE_URL: "file:./test-cache-control.db" },
      stdio: "pipe",
    });
    await prisma.$connect();
    await enableDatingForTests();
  });

  it("sets Cache-Control: no-store on dynamic JSON GET endpoints", async () => {
    const signup = await request(app).post("/api/auth/signup").send({
      email: `cache-user-${Date.now()}@bunny.app`,
      password: "password123",
      name: "Cache User",
      city: "Austin",
      country: "US",
      postalCode: "78704",
      agreedToTerms: true,
    });
    expect(signup.status).toBe(201);
    const token = signup.body.token as string;

    const endpoints = [
      "/api/health",
      "/api/meta",
      "/api/jobs/board",
      "/api/categories",
      "/api/helpers",
      "/api/marketplace/listings",
      "/api/dating",
      "/api/custom-requests",
    ];

    for (const endpoint of endpoints) {
      const res = await request(app).get(endpoint);
      expect(res.status).toBeLessThan(500);
      expectNoStore(res.headers["cache-control"]);
    }

    const authed = [
      "/api/auth/me",
      "/api/users/me/location",
      "/api/jobs/mine",
      "/api/notifications",
      "/api/dating/me",
      "/api/marketplace/mine",
      "/api/favorites",
    ];
    for (const endpoint of authed) {
      const res = await request(app).get(endpoint).set("Authorization", `Bearer ${token}`);
      expect(res.status).toBeLessThan(500);
      expectNoStore(res.headers["cache-control"]);
    }
  });
});

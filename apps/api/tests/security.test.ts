import { beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { execSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(fileURLToPath(import.meta.url));
process.env.DATABASE_URL = "file:./test-security.db";
process.env.JWT_SECRET = "test-secret";
process.env.DEMO_MEMBERSHIP = "true";
process.env.STRIPE_SECRET_KEY = "";
process.env.EMAIL_PROVIDER = "console";
process.env.NODE_ENV = "test";
process.env.RATE_LIMIT_DISABLED = "true";

const { createApp } = await import("../src/app.ts");
const { prisma } = await import("../src/db.ts");

const app = createApp();

describe("prestige security", () => {
  beforeAll(() => {
    execSync("npx prisma db push --skip-generate", {
      cwd: path.resolve(root, ".."),
      env: process.env,
      stdio: "pipe",
    });
  });

  it("returns security headers and a D1 health check", async () => {
    const health = await request(app).get("/api/health");
    expect(health.status).toBe(200);
    expect(health.body).toMatchObject({ ok: true, db: "ok" });
    expect(health.headers["strict-transport-security"]).toBe("max-age=31536000; includeSubDomains; preload");
    expect(health.headers["x-content-type-options"]).toBe("nosniff");
    expect(health.headers["x-frame-options"]).toBe("DENY");
    expect(health.headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
    expect(health.headers["permissions-policy"]).toBe("camera=(self), microphone=(), geolocation=(self)");
    expect(health.headers["content-security-policy"]).toContain("default-src 'none'");
  });

  it("rejects state-changing requests from unknown origins", async () => {
    const blocked = await request(app)
      .post("/api/auth/signin")
      .set("Origin", "https://evil.example")
      .send({ email: "maya@bunny.app", password: "password123" });
    expect(blocked.status).toBe(403);
    expect(blocked.body.error).toBe("Origin is not allowed");
  });

  it("allows localhost origins in non-production", async () => {
    const allowed = await request(app)
      .post("/api/auth/signin")
      .set("Origin", "http://localhost:5173")
      .send({ email: "nobody@example.com", password: "password123" });
    expect(allowed.status).not.toBe(403);
  });

  it("does not leak stack traces on unexpected errors", async () => {
    const missing = await request(app).get("/api/does-not-exist");
    expect(missing.status).toBe(404);
    expect(JSON.stringify(missing.body)).not.toMatch(/stack|prisma|sqlite/i);
  });
});

afterAllCleanup();

function afterAllCleanup() {
  // Keep the suite self-contained; prisma disconnect happens when the process exits.
  void prisma;
}

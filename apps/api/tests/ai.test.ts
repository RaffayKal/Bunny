import { afterEach, beforeAll, describe, expect, it } from "vitest";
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
process.env.GEMINI_API_KEY = "";
process.env.GROQ_API_KEY = "";
process.env.OPENROUTER_API_KEY = "";
process.env.XAI_API_KEY = "";
process.env.BUNNY_AI_PROJECT_TYPE = "underground";
process.env.BUNNY_AI_STEALTH = "true";

const { createApp } = await import("../src/app.ts");
const { prisma } = await import("../src/db.ts");
const { bindCloudflareRuntime, clearCloudflareRuntime } = await import("../src/runtime.ts");
const { CLOUDFLARE_AI_MODELS, setAiFetchForTests } = await import("../src/lib/ai/providers.ts");

const app = createApp();

async function signup(email: string, name: string) {
  const res = await request(app).post("/api/auth/signup").send({
    email,
    password: "password123",
    name,
    city: "Austin",
    country: "US",
    postalCode: "78704",
    agreedToTerms: true,
  });
  expect(res.status).toBe(201);
  return res.body as { token: string; user: { id: string; membershipActive?: boolean } };
}

async function memberToken() {
  const account = await signup(`ai-member-${Date.now()}-${Math.random().toString(16).slice(2)}@example.com`, "Member Assistant User");
  const paid = await request(app)
    .post("/api/membership/pay")
    .set("Authorization", `Bearer ${account.token}`)
    .send({ type: "card" });
  expect(paid.status).toBe(200);
  return account.token;
}

async function adminToken() {
  const account = await signup(`ai-admin-${Date.now()}-${Math.random().toString(16).slice(2)}@example.com`, "Admin Assistant User");
  await prisma.user.update({ where: { id: account.user.id }, data: { isAdmin: true } });
  return account.token;
}

describe("Bunny Assistant", () => {
  beforeAll(() => {
    execSync("npx prisma db push --skip-generate --accept-data-loss", {
      cwd: path.resolve(root, ".."),
      env: { ...process.env, DATABASE_URL: "file:./test.db" },
      stdio: "pipe",
    });
  });

  afterEach(() => {
    process.env.GEMINI_API_KEY = "";
    process.env.GROQ_API_KEY = "";
    process.env.OPENROUTER_API_KEY = "";
    process.env.XAI_API_KEY = "";
    process.env.RATE_LIMIT_DISABLED = "true";
    setAiFetchForTests();
    clearCloudflareRuntime();
  });

  it("returns provider status booleans and no secrets", async () => {
    process.env.GEMINI_API_KEY = "gemini-secret-value";
    process.env.GROQ_API_KEY = "groq-secret-value";
    process.env.XAI_API_KEY = "xai-secret-value";
    const visitor = await request(app).get("/api/ai/status");
    expect(visitor.status).toBe(200);
    expect(visitor.body).toEqual({
      cloudflare: false,
      gemini: true,
      groq: true,
      openrouter: false,
      grok: false,
      smartHelper: true,
    });

    const token = await memberToken();
    const res = await request(app).get("/api/ai/status").set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      cloudflare: false,
      gemini: true,
      groq: true,
      openrouter: false,
      grok: true,
      smartHelper: true,
    });
    const raw = JSON.stringify(res.body);
    expect(raw).not.toMatch(/gemini-secret-value|groq-secret-value|xai-secret-value|API_KEY|secret/i);
    expect(Object.values(res.body).every((value) => typeof value === "boolean")).toBe(true);
  });

  it("rejects empty and oversized assistant prompts", async () => {
    const empty = await request(app).post("/api/ai/assist").send({ mode: "chat", prompt: "   " });
    expect(empty.status).toBe(400);

    const oversized = await request(app)
      .post("/api/ai/assist")
      .send({ mode: "chat", prompt: "a".repeat(1001) });
    expect(oversized.status).toBe(400);
    expect(oversized.body.error).toMatch(/1,000/);
  });

  it("uses Smart Helper when no external provider is configured", async () => {
    const res = await request(app)
      .post("/api/ai/assist")
      .send({ mode: "chat", prompt: "How Bunny works" });
    expect(res.status).toBe(200);
    expect(res.body.provider).toBe("smart");
    expect(res.body.providerLabel).toBe("Smart Helper");
    expect(res.body.reply).toMatch(/\$0\.99 USD\/month \+ applicable taxes/);
    expect(res.body.reply).toMatch(/4-digit PIN/);
  });

  it("maps sofa moving questions to Moving and prices them from Smart Helper", async () => {
    const res = await request(app)
      .post("/api/ai/assist")
      .send({ mode: "chat", prompt: "What is a fair price to move a sofa?" });
    expect(res.status).toBe(200);
    expect(res.body.provider).toBe("smart");
    expect(res.body.reply).toMatch(/Moving/);
    expect(res.body.reply).toMatch(/\$80/);
  });

  it("lets visitors and free non-members use the free providers and never calls Grok", async () => {
    process.env.GEMINI_API_KEY = "gemini-test-key";
    process.env.XAI_API_KEY = "xai-test-key";
    const calls: string[] = [];
    setAiFetchForTests(async (input) => {
      const url = String(input);
      calls.push(url);
      if (url.includes("generativelanguage.googleapis.com")) {
        return Response.json({
          candidates: [{ content: { parts: [{ text: "Gemini explains free joining and posting on Bunny." }] } }],
        });
      }
      return new Response("grok must not be called", { status: 500 });
    });

    const status = await request(app).get("/api/ai/status");
    expect(status.status).toBe(200);
    expect(status.body.grok).toBe(false);
    expect(status.body.gemini).toBe(true);
    expect(status.body).not.toHaveProperty("XAI_API_KEY");

    const visitor = await request(app)
      .post("/api/ai/assist")
      .send({ mode: "chat", prompt: "How Bunny works", provider: "grok" });
    expect(visitor.status).toBe(200);
    expect(visitor.body.code).not.toBe("MEMBERSHIP_REQUIRED");
    expect(visitor.body.provider).toBe("gemini");
    expect(calls.some((url) => url.includes("api.x.ai"))).toBe(false);

    const freeAccount = await signup(`ai-free-${Date.now()}@example.com`, "Free Assistant User");
    expect(freeAccount.user.membershipActive).toBeFalsy();
    const freeUser = await request(app)
      .post("/api/ai/assist")
      .set("Authorization", `Bearer ${freeAccount.token}`)
      .send({ mode: "chat", prompt: "How Bunny works" });
    expect(freeUser.status).toBe(200);
    expect(freeUser.body.code).not.toBe("MEMBERSHIP_REQUIRED");
    expect(freeUser.body.provider).toBe("gemini");
    expect(calls.some((url) => url.includes("api.x.ai"))).toBe(false);
  });

  it("lets an active member fail over from OpenRouter to Grok", async () => {
    process.env.OPENROUTER_API_KEY = "openrouter-test-key";
    process.env.XAI_API_KEY = "xai-test-key";
    const calls: string[] = [];
    setAiFetchForTests(async (input, init) => {
      const url = String(input);
      calls.push(url);
      if (url.includes("openrouter.ai")) {
        return new Response("rate limited", { status: 429 });
      }
      if (url.includes("api.x.ai")) {
        const headers = new Headers(init?.headers);
        expect(headers.get("Authorization")).toBe("Bearer xai-test-key");
        const body = JSON.parse(String(init?.body || "{}")) as { model?: string };
        expect(["grok-4.3", "grok-4.7"]).toContain(body.model);
        return Response.json({
          choices: [{ message: { content: "Grok says Bunny membership unlocks messaging." } }],
        });
      }
      return new Response("unexpected", { status: 500 });
    });

    const token = await memberToken();
    const res = await request(app)
      .post("/api/ai/assist")
      .set("Authorization", `Bearer ${token}`)
      .send({ mode: "chat", prompt: "How does membership work?" });
    expect(res.status).toBe(200);
    expect(res.body.provider).toBe("grok");
    expect(res.body.providerLabel).toBe("Bunny Assistant");
    expect(res.body.reply).toMatch(/membership unlocks messaging/i);
    expect(JSON.stringify(res.body)).not.toMatch(/xai-test-key|XAI_API_KEY/);
    expect(calls.some((url) => url.includes("openrouter.ai"))).toBe(true);
    expect(calls.some((url) => url.includes("api.x.ai"))).toBe(true);
  });

  it("fails over from a 429 provider to the next available provider", async () => {
    process.env.GEMINI_API_KEY = "gemini-test-key";
    process.env.GROQ_API_KEY = "groq-test-key";
    const calls: string[] = [];
    setAiFetchForTests(async (input) => {
      const url = String(input);
      calls.push(url);
      if (url.includes("generativelanguage.googleapis.com")) {
        return new Response("rate limited", { status: 429 });
      }
      if (url.includes("api.groq.com")) {
        return Response.json({
          choices: [{ message: { content: "Groq says membership unlocks messaging on Bunny." } }],
        });
      }
      return new Response("unexpected", { status: 500 });
    });

    const res = await request(app)
      .post("/api/ai/assist")
      .send({ mode: "chat", prompt: "How does membership work?" });
    expect(res.status).toBe(200);
    expect(res.body.provider).toBe("groq");
    expect(res.body.providerLabel).toBe("Groq");
    expect(res.body.reply).toMatch(/membership unlocks messaging/i);
    expect(calls.some((url) => url.includes("generativelanguage.googleapis.com"))).toBe(true);
    expect(calls.some((url) => url.includes("api.groq.com"))).toBe(true);
  });

  it("reads Cloudflare Workers AI { response } replies from a current model", async () => {
    const models: string[] = [];
    bindCloudflareRuntime({
      ai: {
        run: async (model, input) => {
          models.push(model);
          expect(CLOUDFLARE_AI_MODELS).toContain(model);
          expect(model).not.toMatch(/llama-3\.1-8b-instruct|llama-3\.2-3b-instruct/);
          expect(Array.isArray(input.messages) || typeof input.prompt === "string").toBe(true);
          return { response: "Cloudflare Workers AI explains Protected Payment and the 4-digit PIN." };
        },
      },
    });

    const res = await request(app)
      .post("/api/ai/assist")
      .send({ mode: "chat", prompt: "How does Protected Payment work?" });
    expect(res.status).toBe(200);
    expect(res.body.provider).toBe("cloudflare");
    expect(res.body.providerLabel).toBe("Cloudflare AI");
    expect(res.body.reply).toMatch(/4-digit PIN/);
    expect(models[0]).toBe("@cf/meta/llama-3.3-70b-instruct-fp8-fast");
  });

  it("lets an admin pin one provider and ignores provider for non-admins", async () => {
    process.env.GEMINI_API_KEY = "gemini-test-key";
    bindCloudflareRuntime({
      ai: {
        run: async () => ({ response: "Cloudflare pinned reply about Bunny membership." }),
      },
    });
    setAiFetchForTests(async (input) => {
      if (String(input).includes("generativelanguage.googleapis.com")) {
        return Response.json({
          candidates: [{ content: { parts: [{ text: "Gemini failover reply about Bunny membership." }] } }],
        });
      }
      return new Response("unexpected", { status: 500 });
    });

    const visitor = await request(app)
      .post("/api/ai/assist")
      .send({ mode: "chat", prompt: "How does membership work?", provider: "gemini" });
    expect(visitor.status).toBe(200);
    expect(visitor.body.provider).toBe("cloudflare");

    const token = await adminToken();
    const pinned = await request(app)
      .post("/api/ai/assist")
      .set("Authorization", `Bearer ${token}`)
      .send({ mode: "chat", prompt: "How does membership work?", provider: "gemini" });
    expect(pinned.status).toBe(200);
    expect(pinned.body.provider).toBe("gemini");
    expect(pinned.body.reply).toMatch(/Gemini failover reply/);

    process.env.XAI_API_KEY = "xai-test-key";
    setAiFetchForTests(async (input) => {
      if (String(input).includes("api.x.ai")) {
        return Response.json({
          choices: [{ message: { content: "Grok pinned reply about Bunny membership." } }],
        });
      }
      return new Response("unexpected", { status: 500 });
    });
    const grokPinned = await request(app)
      .post("/api/ai/assist")
      .set("Authorization", `Bearer ${token}`)
      .send({ mode: "chat", prompt: "How does membership work?", provider: "grok" });
    expect(grokPinned.status).toBe(200);
    expect(grokPinned.body.provider).toBe("grok");
    expect(grokPinned.body.reply).toMatch(/Grok pinned reply/);
  });

  it("fails over from a Cloudflare AI error to Gemini", async () => {
    process.env.GEMINI_API_KEY = "gemini-test-key";
    bindCloudflareRuntime({
      ai: {
        run: async () => {
          const error = new Error("quota") as Error & { status: number };
          error.status = 429;
          throw error;
        },
      },
    });
    setAiFetchForTests(async (input) => {
      if (String(input).includes("generativelanguage.googleapis.com")) {
        return Response.json({
          candidates: [{ content: { parts: [{ text: "Gemini explains Protected Payment and the 4-digit PIN." }] } }],
        });
      }
      return new Response("unexpected", { status: 500 });
    });

    const res = await request(app)
      .post("/api/ai/assist")
      .send({ mode: "chat", prompt: "How does Protected Payment work?" });
    expect(res.status).toBe(200);
    expect(res.body.provider).toBe("gemini");
    expect(res.body.reply).toMatch(/4-digit PIN/);
  });

  it("strips contact details from assistant drafts and chat replies", async () => {
    process.env.GROQ_API_KEY = "groq-test-key";
    setAiFetchForTests(async () =>
      Response.json({
        choices: [
          {
            message: {
              content: JSON.stringify({
                title: "Move a sofa, call 512-555-0199",
                description: "Email me at helper@example.com or pay with Venmo after the move.",
                categorySlug: "moving",
                suggestedPriceUsd: 80,
                tips: ["Text me at 512-555-0100", "Keep updates in Bunny"],
              }),
            },
          },
        ],
      }),
    );

    const draft = await request(app)
      .post("/api/ai/assist")
      .send({ mode: "draft", draftKind: "job", prompt: "Need help moving a sofa" });
    expect(draft.status).toBe(200);
    const packed = JSON.stringify(draft.body);
    expect(packed).not.toMatch(/512-555-0199|512-555-0100|helper@example.com|Venmo/i);
    expect(draft.body.draft.categorySlug).toBe("moving");

    setAiFetchForTests(async () =>
      Response.json({
        choices: [{ message: { content: "Reach me at hirer@example.com or 415-555-0142." } }],
      }),
    );
    const chat = await request(app)
      .post("/api/ai/assist")
      .send({ mode: "chat", prompt: "How do I contact a helper?" });
    expect(chat.status).toBe(200);
    expect(JSON.stringify(chat.body)).not.toMatch(/hirer@example.com|415-555-0142/);
  });
});

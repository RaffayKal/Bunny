import { handleAsNodeRequest } from "cloudflare:node";
import { createApp } from "./app.js";
import { prisma } from "./db.js";
import { bindCloudflareRuntime } from "./runtime.js";
import { bootstrapProductionAdmin } from "./lib/bootstrap.js";
import { ensurePlatformDefaults } from "./lib/settings.js";

const PORT = 8080;
const DEFAULT_ALLOWED_ORIGINS = [
  "https://playbunny.app",
  "https://www.playbunny.app",
  "https://bunny-web-dgc.pages.dev",
];

declare global {
  interface Env {
    JWT_SECRET?: string;
    STRIPE_SECRET_KEY?: string;
    STRIPE_WEBHOOK_SECRET?: string;
    STRIPE_PUBLISHABLE_KEY?: string;
    STRIPE_CONNECT_CLIENT_ID?: string;
    ADMIN_EMAIL?: string;
    ADMIN_PASSWORD?: string;
    RESEND_API_KEY?: string;
    REVENUECAT_API_KEY?: string;
    STORE_BILLING_WEBHOOK_SECRET?: string;
    CHECKR_API_KEY?: string;
    CHECKR_WEBHOOK_SECRET?: string;
    GEMINI_API_KEY?: string;
    GROQ_API_KEY?: string;
    OPENROUTER_API_KEY?: string;
    XAI_API_KEY?: string;
    GOOGLE_CLIENT_ID?: string;
    GOOGLE_CLIENT_SECRET?: string;
    X_CLIENT_ID?: string;
    X_CLIENT_SECRET?: string;
    FACEBOOK_CLIENT_ID?: string;
    FACEBOOK_CLIENT_SECRET?: string;
    REDDIT_CLIENT_ID?: string;
    REDDIT_CLIENT_SECRET?: string;
    GITHUB_CLIENT_ID?: string;
    GITHUB_CLIENT_SECRET?: string;
    DISCORD_CLIENT_ID?: string;
    DISCORD_CLIENT_SECRET?: string;
    API_PUBLIC_URL?: string;
    WEB_PUBLIC_URL?: string;
    BUNNY_AI_PROJECT_TYPE?: string;
    BUNNY_AI_STEALTH?: string;
    ALLOWED_ORIGINS?: string;
    APP_URL?: string;
    API_URL?: string;
    AI?: {
      run: (model: string, input: Record<string, unknown>) => Promise<unknown>;
    };
  }
}

let ready: Promise<void> | null = null;
let isolateQueue: Promise<unknown> = Promise.resolve();

function applyWorkerEnv(env: Env) {
  // Bind AI before Express handles any request so /api/ai/status and /api/ai/assist see env.AI.
  bindCloudflareRuntime({ d1: env.DB, uploads: env.UPLOADS, ai: env.AI });
  process.env.BUNNY_RUNTIME = "cloudflare";
  for (const [key, value] of Object.entries(env)) {
    if (typeof value === "string" && key !== "NODE_ENV") process.env[key] = value;
  }
}

async function ensureReady(env: Env) {
  applyWorkerEnv(env);
  if (!process.env.JWT_SECRET) {
    throw new Error("JWT_SECRET must be set as a Worker secret");
  }
  if (!ready) {
    ready = (async () => {
      await prisma.$connect();
      await ensurePlatformDefaults();
      await bootstrapProductionAdmin();
      const app = createApp();
      app.listen(PORT);
    })();
  }
  await ready;
}

function enqueue<T>(task: () => Promise<T>) {
  const run = isolateQueue.then(task, task);
  isolateQueue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

function allowedOrigins(env: Env) {
  const extra = (env.ALLOWED_ORIGINS || "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  return new Set([...DEFAULT_ALLOWED_ORIGINS, ...extra]);
}

function applyWorkerHeaders(request: Request, env: Env, response: Response) {
  const headers = new Headers(response.headers);
  headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains; preload");
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("X-Frame-Options", "DENY");
  headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  headers.set("Permissions-Policy", "camera=(self), microphone=(), geolocation=(self)");
  headers.set(
    "Content-Security-Policy",
    "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; img-src 'self' data: blob:; connect-src 'self' https://api.stripe.com https://checkout.stripe.com",
  );
  const origin = request.headers.get("Origin");
  if (origin && allowedOrigins(env).has(origin)) {
    headers.set("Access-Control-Allow-Origin", origin);
    headers.set("Access-Control-Allow-Credentials", "true");
    headers.set("Vary", "Origin");
  } else if (!headers.has("Vary")) {
    headers.set("Vary", "Origin");
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

async function jsonNotFoundIfNeeded(request: Request, response: Response) {
  const path = new URL(request.url).pathname;
  if (!path.startsWith("/api/") || response.status !== 404) return response;
  const contentType = response.headers.get("content-type") || "";
  if (contentType.includes("application/json")) return response;
  return new Response(JSON.stringify({ error: "Not found" }), {
    status: 404,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

export default {
  async fetch(request: Request, env: Env) {
    return enqueue(async () => {
      await ensureReady(env);
      const nodeResponse = await handleAsNodeRequest(PORT, request);
      const normalized = await jsonNotFoundIfNeeded(request, nodeResponse);
      return applyWorkerHeaders(request, env, normalized);
    });
  },
} satisfies ExportedHandler<Env>;

import { handleAsNodeRequest } from "cloudflare:node";
import { createApp } from "./app.js";
import { prisma } from "./db.js";
import { bindCloudflareRuntime } from "./runtime.js";
import { bootstrapProductionAdmin } from "./lib/bootstrap.js";
import { ensurePlatformDefaults } from "./lib/settings.js";

const PORT = 8080;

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
  }
}

let ready: Promise<void> | null = null;

function applyWorkerEnv(env: Env) {
  bindCloudflareRuntime({ d1: env.DB, uploads: env.UPLOADS });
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

export default {
  async fetch(request: Request, env: Env) {
    await ensureReady(env);
    return handleAsNodeRequest(PORT, request);
  },
} satisfies ExportedHandler<Env>;

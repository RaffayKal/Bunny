import { createApp } from "./app.js";
import { prisma } from "./db.js";
import { bootstrapProductionAdmin } from "./lib/bootstrap.js";
import { ensurePlatformDefaults } from "./lib/settings.js";
import {
  bindCloudflareRuntime,
  runWithCloudflareRuntime,
  type BunnyAiBinding,
  type BunnyD1,
  type BunnyR2Bucket,
} from "./runtime.js";

export const WORKER_PORT = 8080;
export const WORKER_REQUEST_TIMEOUT_MS = 120_000;

const DEFAULT_ALLOWED_ORIGINS = [
  "https://playbunny.app",
  "https://www.playbunny.app",
  "https://bunny-web-dgc.pages.dev",
];

export type WorkerEnv = {
  DB?: BunnyD1;
  UPLOADS?: BunnyR2Bucket;
  AI?: BunnyAiBinding;
  JWT_SECRET?: string;
  ALLOWED_ORIGINS?: string;
  [key: string]: unknown;
};

export type NodeRequestDispatcher = (request: Request) => Promise<Response>;

export type WorkerHandleOptions = {
  timeoutMs?: number;
  bootstrap?: () => Promise<void>;
};

let initialized = false;
let serverStarted = false;
let bootstrapOverride: (() => Promise<void>) | null = null;

export class WorkerRequestTimeoutError extends Error {
  constructor() {
    super("Worker request timed out");
    this.name = "WorkerRequestTimeoutError";
  }
}

export class WorkerRequestAbortedError extends Error {
  constructor() {
    super("Worker request aborted");
    this.name = "WorkerRequestAbortedError";
  }
}

export function setWorkerBootstrapForTests(bootstrap: (() => Promise<void>) | null) {
  bootstrapOverride = bootstrap;
}

export function resetWorkerIsolateStateForTests() {
  initialized = false;
  serverStarted = false;
  bootstrapOverride = null;
}

function applyWorkerEnv(env: WorkerEnv) {
  // Bind AI before Express handles any request so /api/ai/status and /api/ai/assist see env.AI.
  bindCloudflareRuntime({ d1: env.DB, uploads: env.UPLOADS, ai: env.AI });
  process.env.BUNNY_RUNTIME = "cloudflare";
  for (const [key, value] of Object.entries(env)) {
    if (typeof value === "string" && key !== "NODE_ENV") process.env[key] = value;
  }
}

async function defaultBootstrap() {
  await prisma.$connect();
  await ensurePlatformDefaults();
  await bootstrapProductionAdmin();
  if (!serverStarted) {
    const app = createApp();
    app.listen(WORKER_PORT);
    serverStarted = true;
  }
}

export async function ensureReady(env: WorkerEnv, bootstrap = bootstrapOverride ?? defaultBootstrap) {
  applyWorkerEnv(env);
  if (!process.env.JWT_SECRET) {
    throw new Error("JWT_SECRET must be set as a Worker secret");
  }
  // Never share a module-level Promise across Worker requests. Cloudflare's
  // handle_cross_request_promise_resolution flag binds a promise to the request
  // that created it, so a later request awaiting that promise 500s after the
  // first request ends (this broke OAuth preflight and /api/auth/providers).
  if (initialized) return;
  try {
    await bootstrap();
    initialized = true;
  } catch (error) {
    initialized = false;
    throw error;
  }
}

function allowedOrigins(env: WorkerEnv) {
  const extra = (typeof env.ALLOWED_ORIGINS === "string" ? env.ALLOWED_ORIGINS : "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  return new Set([...DEFAULT_ALLOWED_ORIGINS, ...extra]);
}

export function applyWorkerHeaders(request: Request, env: WorkerEnv, response: Response) {
  const headers = new Headers(response.headers);
  headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains; preload");
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("X-Frame-Options", "DENY");
  if (!headers.has("Referrer-Policy")) {
    headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  }
  headers.set("Permissions-Policy", "camera=(self), microphone=(), geolocation=(self)");
  if (!headers.has("Content-Security-Policy")) {
    headers.set(
      "Content-Security-Policy",
      "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; img-src 'self' data: blob:; connect-src 'self' https://api.stripe.com https://checkout.stripe.com",
    );
  }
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

export async function jsonNotFoundIfNeeded(request: Request, response: Response) {
  const path = new URL(request.url).pathname;
  if (!path.startsWith("/api/") || response.status !== 404) return response;
  const contentType = response.headers.get("content-type") || "";
  if (contentType.includes("application/json")) return response;
  return new Response(JSON.stringify({ error: "Not found" }), {
    status: 404,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

function jsonError(status: number, error: string) {
  return new Response(JSON.stringify({ error }), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

export async function withRequestLimits<T>(
  request: Request,
  work: () => Promise<T>,
  timeoutMs = WORKER_REQUEST_TIMEOUT_MS,
): Promise<T> {
  const signal = request.signal;
  if (signal?.aborted) throw new WorkerRequestAbortedError();

  let timer: ReturnType<typeof setTimeout> | undefined;
  let onAbort: (() => void) | undefined;
  try {
    return await new Promise<T>((resolve, reject) => {
      timer = setTimeout(() => reject(new WorkerRequestTimeoutError()), timeoutMs);
      if (signal) {
        onAbort = () => reject(new WorkerRequestAbortedError());
        signal.addEventListener("abort", onAbort, { once: true });
      }
      work().then(resolve, reject);
    });
  } finally {
    if (timer) clearTimeout(timer);
    if (signal && onAbort) signal.removeEventListener("abort", onAbort);
  }
}

export async function handleWorkerFetch(
  request: Request,
  env: WorkerEnv,
  dispatch: NodeRequestDispatcher,
  options: WorkerHandleOptions = {},
): Promise<Response> {
  const bindings = { d1: env.DB, uploads: env.UPLOADS, ai: env.AI };
  try {
    return await runWithCloudflareRuntime(bindings, async () => {
      applyWorkerEnv(env);
      return await withRequestLimits(
        request,
        async () => {
          await ensureReady(env, options.bootstrap ?? bootstrapOverride ?? defaultBootstrap);
          const nodeResponse = await dispatch(request);
          const normalized = await jsonNotFoundIfNeeded(request, nodeResponse);
          return applyWorkerHeaders(request, env, normalized);
        },
        options.timeoutMs ?? WORKER_REQUEST_TIMEOUT_MS,
      );
    });
  } catch (error) {
    if (error instanceof WorkerRequestAbortedError) {
      return applyWorkerHeaders(request, env, jsonError(499, "Request aborted"));
    }
    if (error instanceof WorkerRequestTimeoutError) {
      return applyWorkerHeaders(request, env, jsonError(504, "Request timed out"));
    }
    throw error;
  }
}

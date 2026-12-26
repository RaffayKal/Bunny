import { handleAsNodeRequest } from "cloudflare:node";
import { handleWorkerFetch, WORKER_PORT, type WorkerEnv } from "./workerHandler.js";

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

export default {
  async fetch(request: Request, env: Env) {
    return handleWorkerFetch(request, env as WorkerEnv, (nodeRequest) =>
      handleAsNodeRequest(WORKER_PORT, nodeRequest),
    );
  },
} satisfies ExportedHandler<Env>;

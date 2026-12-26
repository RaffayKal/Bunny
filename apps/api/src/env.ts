import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PAGES_ORIGIN = "https://playbunny.app";
const SANDBOX_STRIPE_PRICE_ID = "price_1UqLYxRtVH6lDm1ardmAZLaA";

function runningOnCloudflareWorkers() {
  return typeof navigator !== "undefined" && navigator.userAgent === "Cloudflare-Workers";
}

function loadLocalEnvFiles() {
  if (runningOnCloudflareWorkers()) return;
  try {
    const here = path.dirname(fileURLToPath(import.meta.url));
    dotenv.config({ path: path.resolve(here, "../.env") });
    dotenv.config({ path: path.resolve(here, "../../../.env") });
  } catch {
    // Cloudflare Workers has no local .env files; secrets come from Worker bindings.
  }
}

loadLocalEnvFiles();

function readEnv(name: string) {
  return process.env[name] || "";
}

function jwtSecret() {
  const value = readEnv("JWT_SECRET");
  if (value) return value;
  if ((process.env.NODE_ENV || "") === "production" || process.env.BUNNY_RUNTIME === "cloudflare") {
    return "";
  }
  return "dev-bunny-jwt-secret-change-me";
}

export const env = {
  get port() {
    return Number(process.env.PORT || 4000);
  },
  get nodeEnv() {
    if (process.env.BUNNY_RUNTIME === "cloudflare") return "production";
    return process.env.NODE_ENV || "development";
  },
  get jwtSecret() {
    return jwtSecret();
  },
  get appUrl() {
    return process.env.APP_URL || "http://localhost:5173";
  },
  get apiUrl() {
    return process.env.API_PUBLIC_URL || process.env.API_URL || "http://localhost:4000";
  },
  get webUrl() {
    return process.env.WEB_PUBLIC_URL || process.env.APP_URL || "http://localhost:5173";
  },
  get databaseUrl() {
    return process.env.DATABASE_URL || "file:./dev.db";
  },
  get demoMembership() {
    return process.env.DEMO_MEMBERSHIP !== "false";
  },
  get stripeSecretKey() {
    return readEnv("STRIPE_SECRET_KEY");
  },
  get stripePublishableKey() {
    return readEnv("STRIPE_PUBLISHABLE_KEY");
  },
  get stripeWebhookSecret() {
    return readEnv("STRIPE_WEBHOOK_SECRET");
  },
  get stripePriceId() {
    return process.env.STRIPE_PRICE_ID || SANDBOX_STRIPE_PRICE_ID;
  },
  get stripeConnectClientId() {
    return readEnv("STRIPE_CONNECT_CLIENT_ID");
  },
  get stripeConnectCountry() {
    return process.env.STRIPE_CONNECT_COUNTRY || "US";
  },
  get membershipPriceCents() {
    return parseMembershipPriceCents(process.env.MEMBERSHIP_PRICE_CENTS);
  },
  get emailProvider() {
    return (process.env.EMAIL_PROVIDER || "console").toLowerCase();
  },
  get resendApiKey() {
    return readEnv("RESEND_API_KEY");
  },
  get emailFrom() {
    return process.env.EMAIL_FROM || "Bunny <noreply@bunny.app>";
  },
  get allowedOrigins() {
    return parseOrigins(process.env.ALLOWED_ORIGINS);
  },
  get allowDemoSeed() {
    return process.env.ALLOW_DEMO_SEED === "true";
  },
  get adminEmail() {
    return readEnv("ADMIN_EMAIL");
  },
  get adminPassword() {
    return readEnv("ADMIN_PASSWORD");
  },
  get r2AccountId() {
    return readEnv("R2_ACCOUNT_ID");
  },
  get r2AccessKeyId() {
    return readEnv("R2_ACCESS_KEY_ID");
  },
  get r2SecretAccessKey() {
    return readEnv("R2_SECRET_ACCESS_KEY");
  },
  get r2BucketName() {
    return process.env.R2_BUCKET_NAME || "bunny-uploads";
  },
  get r2PublicUrl() {
    return readEnv("R2_PUBLIC_URL");
  },
  get rateLimitDisabled() {
    return process.env.RATE_LIMIT_DISABLED === "true";
  },
  get checkrApiKey() {
    return readEnv("CHECKR_API_KEY");
  },
  get checkrPackage() {
    return process.env.CHECKR_PACKAGE || "tasker_pro";
  },
  get checkrWebhookSecret() {
    return readEnv("CHECKR_WEBHOOK_SECRET");
  },
  get storeBillingWebhookSecret() {
    return readEnv("STORE_BILLING_WEBHOOK_SECRET");
  },
  get revenueCatApiKey() {
    return readEnv("REVENUECAT_API_KEY");
  },
  get geminiApiKey() {
    return readEnv("GEMINI_API_KEY");
  },
  get groqApiKey() {
    return readEnv("GROQ_API_KEY");
  },
  get openRouterApiKey() {
    return readEnv("OPENROUTER_API_KEY");
  },
  get xaiApiKey() {
    return readEnv("XAI_API_KEY");
  },
  get googleClientId() {
    return readEnv("GOOGLE_CLIENT_ID");
  },
  get googleClientSecret() {
    return readEnv("GOOGLE_CLIENT_SECRET");
  },
  get xClientId() {
    return readEnv("X_CLIENT_ID");
  },
  get xClientSecret() {
    return readEnv("X_CLIENT_SECRET");
  },
  get facebookClientId() {
    return readEnv("FACEBOOK_CLIENT_ID");
  },
  get facebookClientSecret() {
    return readEnv("FACEBOOK_CLIENT_SECRET");
  },
  get redditClientId() {
    return readEnv("REDDIT_CLIENT_ID");
  },
  get redditClientSecret() {
    return readEnv("REDDIT_CLIENT_SECRET");
  },
  get githubClientId() {
    return readEnv("GITHUB_CLIENT_ID");
  },
  get githubClientSecret() {
    return readEnv("GITHUB_CLIENT_SECRET");
  },
  get discordClientId() {
    return readEnv("DISCORD_CLIENT_ID");
  },
  get discordClientSecret() {
    return readEnv("DISCORD_CLIENT_SECRET");
  },
  // Underground / stealth helper flags. Not exposed on public status or marketing surfaces.
  get bunnyAiProjectType() {
    return (process.env.BUNNY_AI_PROJECT_TYPE || "underground").toLowerCase();
  },
  get bunnyAiStealth() {
    return process.env.BUNNY_AI_STEALTH !== "false";
  },
};

export function checkrApiKey() {
  return process.env.CHECKR_API_KEY || env.checkrApiKey;
}

export function checkrEnabled() {
  return Boolean(checkrApiKey());
}

export function backgroundCheckSimulationEnabled() {
  if (checkrEnabled()) return false;
  if (!isProduction()) return true;
  return process.env.DEMO_MEMBERSHIP === "true";
}

export function checkrPackage() {
  return process.env.CHECKR_PACKAGE || env.checkrPackage || "tasker_pro";
}

export function storeBillingWebhookSecret() {
  return process.env.STORE_BILLING_WEBHOOK_SECRET || env.storeBillingWebhookSecret;
}

export function revenueCatApiKey() {
  return process.env.REVENUECAT_API_KEY || env.revenueCatApiKey;
}

export function storeBillingEnabled() {
  return Boolean(revenueCatApiKey() || process.env.EXPO_PUBLIC_REVENUECAT_API_KEY);
}

function parseMembershipPriceCents(raw: string | undefined) {
  if (raw == null || raw.trim() === "") return 99;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1) return 99;
  return value;
}

function parseOrigins(raw: string | undefined) {
  const origins = !raw || !raw.trim()
    ? ["http://localhost:5173", "http://localhost:8081", "http://127.0.0.1:5173"]
    : raw
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean);
  if (!origins.includes(PAGES_ORIGIN)) origins.push(PAGES_ORIGIN);
  if (!origins.includes("https://www.playbunny.app")) origins.push("https://www.playbunny.app");
  if (!origins.includes("https://bunny-web-dgc.pages.dev")) origins.push("https://bunny-web-dgc.pages.dev");
  return origins;
}

export function membershipPriceMajor() {
  return env.membershipPriceCents / 100;
}

export function stripeEnabled() {
  return Boolean(env.stripeSecretKey);
}

export function demoPaymentsEnabled() {
  return !stripeEnabled() || env.demoMembership;
}

export function isProduction() {
  return env.nodeEnv === "production";
}

export function r2AccountId() {
  return process.env.R2_ACCOUNT_ID || env.r2AccountId;
}

export function r2AccessKeyId() {
  return process.env.R2_ACCESS_KEY_ID || env.r2AccessKeyId;
}

export function r2SecretAccessKey() {
  return process.env.R2_SECRET_ACCESS_KEY || env.r2SecretAccessKey;
}

export function r2BucketName() {
  return process.env.R2_BUCKET_NAME || env.r2BucketName || "bunny-uploads";
}

export function r2Enabled() {
  return Boolean(r2AccountId() && r2AccessKeyId() && r2SecretAccessKey() && r2BucketName());
}

export function shouldAutoVerifyEmail() {
  return !isProduction();
}

export function shouldSeedDemoAccounts() {
  return !isProduction() || process.env.ALLOW_DEMO_SEED === "true" || env.allowDemoSeed;
}

export const LIVE_STRIPE_PRICE_ID = "price_1UqLYz2OgjJbh1wBgIyjMMxS";
export const SANDBOX_MEMBERSHIP_PRICE_ID = SANDBOX_STRIPE_PRICE_ID;

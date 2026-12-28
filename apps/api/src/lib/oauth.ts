import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import type { User } from "@prisma/client";
import { prisma } from "../db.js";
import { env } from "../env.js";
import { HttpError } from "./http.js";
import { getAllowNewSignups } from "./settings.js";
import { issueAuthToken } from "./tokens.js";
import { isDeletedAccount } from "./accountDeletion.js";
import { containsContactInfo } from "@bunny/shared";

export const OAUTH_PROVIDERS = ["google", "x", "facebook", "reddit", "github", "discord"] as const;
export type OAuthProvider = (typeof OAUTH_PROVIDERS)[number];

export const OAUTH_PLACEHOLDER_EMAIL_DOMAIN = "oauth.bunny.invalid";
const STATE_TTL_MS = 10 * 60 * 1000;
const OAUTH_USER_AGENT = "BunnyApp/1.0 (https://playbunny.app)";

export type OAuthProfile = {
  provider: OAuthProvider;
  providerUserId: string;
  email: string | null;
  emailVerified: boolean;
  name: string;
};

type ProviderConfig = {
  clientId: string;
  clientSecret: string;
};

type FetchLike = typeof fetch;

let oauthFetch: FetchLike = globalThis.fetch.bind(globalThis);

export function setOAuthFetchForTests(fn: FetchLike | null) {
  oauthFetch = fn ?? globalThis.fetch.bind(globalThis);
}

export function isOAuthProvider(value: string): value is OAuthProvider {
  return (OAUTH_PROVIDERS as readonly string[]).includes(value);
}

export function oauthProviderLabel(provider: OAuthProvider) {
  switch (provider) {
    case "google":
      return "Google";
    case "x":
      return "X";
    case "facebook":
      return "Facebook";
    case "reddit":
      return "Reddit";
    case "github":
      return "GitHub";
    case "discord":
      return "Discord";
  }
}

function providerConfig(provider: OAuthProvider): ProviderConfig {
  switch (provider) {
    case "google":
      return { clientId: env.googleClientId, clientSecret: env.googleClientSecret };
    case "x":
      return { clientId: env.xClientId, clientSecret: env.xClientSecret };
    case "facebook":
      return { clientId: env.facebookClientId, clientSecret: env.facebookClientSecret };
    case "reddit":
      return { clientId: env.redditClientId, clientSecret: env.redditClientSecret };
    case "github":
      return { clientId: env.githubClientId, clientSecret: env.githubClientSecret };
    case "discord":
      return { clientId: env.discordClientId, clientSecret: env.discordClientSecret };
  }
}

export function isOAuthProviderConfigured(provider: OAuthProvider) {
  const config = providerConfig(provider);
  return Boolean(config.clientId && config.clientSecret);
}

export function listOAuthProviders() {
  return OAUTH_PROVIDERS.map((id) => ({
    id,
    name: oauthProviderLabel(id),
    enabled: isOAuthProviderConfigured(id),
    startPath: `/api/auth/oauth/${id}/start`,
  }));
}

export function oauthCallbackUrl(provider: OAuthProvider) {
  return `${env.apiUrl.replace(/\/$/, "")}/api/auth/oauth/${provider}/callback`;
}

function allowedWebOrigins() {
  const origins = new Set(env.allowedOrigins);
  for (const value of [env.appUrl, env.webUrl]) {
    try {
      origins.add(new URL(value).origin);
    } catch {
      // Ignore invalid configured URLs.
    }
  }
  return origins;
}

export function resolveWebOrigin(raw: string | undefined) {
  const fallback = (() => {
    try {
      return new URL(env.webUrl).origin;
    } catch {
      return "http://localhost:5173";
    }
  })();
  if (!raw) return fallback;
  try {
    const url = new URL(raw);
    if (url.protocol === "bunny:" || url.protocol === "exp:") return `${url.protocol}//oauth`;
    if ((url.protocol === "http:" || url.protocol === "https:") && allowedWebOrigins().has(url.origin)) {
      return url.origin;
    }
  } catch {
    // Fall through to the default web origin.
  }
  return fallback;
}

export function resolveRedirectPath(raw: string | undefined, mode: "signin" | "signup") {
  const fallback = mode === "signup" ? "/membership" : "/";
  if (!raw) return fallback;
  const value = raw.trim();
  if (!value) return fallback;
  if (value.startsWith("bunny://") || value.startsWith("exp://")) return value;
  if (value.startsWith("/") && !value.startsWith("//") && !value.includes("\\") && !value.includes("://")) {
    return value;
  }
  try {
    const url = new URL(value);
    if (url.protocol === "bunny:" || url.protocol === "exp:") return value;
    if ((url.protocol === "http:" || url.protocol === "https:") && allowedWebOrigins().has(url.origin)) {
      return `${url.pathname}${url.search}` || fallback;
    }
  } catch {
    return fallback;
  }
  return fallback;
}

function base64Url(buffer: Buffer) {
  return buffer.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function createPkcePair() {
  const verifier = base64Url(crypto.randomBytes(32));
  const challenge = base64Url(crypto.createHash("sha256").update(verifier).digest());
  return { verifier, challenge };
}

function signStateId(id: string) {
  return crypto.createHmac("sha256", env.jwtSecret || "dev-bunny-jwt-secret-change-me").update(id).digest("hex");
}

export function encodeOAuthState(id: string) {
  return `${id}.${signStateId(id)}`;
}

export function decodeOAuthState(state: string) {
  const [id, signature] = state.split(".");
  if (!id || !signature) return null;
  const expected = signStateId(id);
  const left = Buffer.from(signature);
  const right = Buffer.from(expected);
  if (left.length !== right.length || !crypto.timingSafeEqual(left, right)) return null;
  return id;
}

const OAUTH_POLL_ID_RE = /^[a-f0-9]{32,64}$/i;
const OAUTH_POLL_TTL_MS = 3 * 60 * 1000;

export function isValidOAuthPollId(value: string) {
  return OAUTH_POLL_ID_RE.test(value);
}

export function sha256Hex(value: string) {
  return crypto.createHash("sha256").update(value).digest("hex");
}

export function oauthPollRowId(pollId: string) {
  return `poll:${sha256Hex(pollId)}`;
}

export function encodeOAuthMode(mode: "signin" | "signup", pollId?: string) {
  return pollId ? `${mode}|poll:${pollId}` : mode;
}

export function parseOAuthMode(raw: string): { mode: "signin" | "signup"; pollId: string | null } {
  const [base, pollPart] = raw.split("|poll:");
  const mode = base === "signup" ? "signup" : "signin";
  const pollId = pollPart && isValidOAuthPollId(pollPart) ? pollPart : null;
  return { mode, pollId };
}

export async function storeOAuthPollResult(opts: {
  pollId: string;
  webOrigin: string;
  exchangeCode?: string;
  redirectPath?: string;
  mode?: string;
  errorMessage?: string;
}) {
  const id = oauthPollRowId(opts.pollId);
  const success = Boolean(opts.exchangeCode) && !opts.errorMessage;
  const data = {
    provider: "poll",
    codeVerifier: success ? opts.exchangeCode || "" : "",
    redirectPath: success ? opts.redirectPath || "/" : opts.errorMessage || "Social sign-in could not be completed. Please try again.",
    webOrigin: opts.webOrigin,
    mode: success ? `ready:${opts.mode === "signup" ? "signup" : "signin"}` : "error",
    agreedToTerms: false,
    expiresAt: new Date(Date.now() + OAUTH_POLL_TTL_MS),
  };
  await prisma.oAuthState.deleteMany({ where: { id } });
  await prisma.oAuthState.create({ data: { id, ...data } });
}

export async function consumeOAuthPollResult(pollId: string) {
  const id = oauthPollRowId(pollId);
  const row = await prisma.oAuthState.findUnique({ where: { id } });
  if (!row) return { status: "pending" as const };
  try {
    await prisma.oAuthState.delete({ where: { id } });
  } catch {
    return { status: "pending" as const };
  }
  if (row.expiresAt.getTime() < Date.now()) return { status: "pending" as const };
  if (row.mode === "error") return { status: "error" as const, error: row.redirectPath };
  return {
    status: "ready" as const,
    code: row.codeVerifier,
    redirect: row.redirectPath,
    mode: row.mode.replace(/^ready:/, ""),
  };
}

export async function createOAuthStart(opts: {
  provider: OAuthProvider;
  redirect?: string;
  origin?: string;
  mode?: string;
  agreedToTerms?: boolean;
  pollId?: string;
}) {
  if (!isOAuthProviderConfigured(opts.provider)) {
    throw new HttpError(
      400,
      `${oauthProviderLabel(opts.provider)} sign-in is not available yet. Please use email and password.`,
      "OAUTH_PROVIDER_UNCONFIGURED",
    );
  }

  await prisma.oAuthState.deleteMany({ where: { expiresAt: { lt: new Date() } } });

  const mode = opts.mode === "signup" ? "signup" : "signin";
  const pollId = opts.pollId && isValidOAuthPollId(opts.pollId) ? opts.pollId : undefined;
  const id = crypto.randomBytes(24).toString("hex");
  const pkce = opts.provider === "x" ? createPkcePair() : { verifier: "", challenge: "" };
  const webOrigin = resolveWebOrigin(opts.origin);
  const redirectPath = resolveRedirectPath(opts.redirect, mode);

  await prisma.oAuthState.create({
    data: {
      id,
      provider: opts.provider,
      codeVerifier: pkce.verifier,
      redirectPath,
      webOrigin,
      mode: encodeOAuthMode(mode, pollId),
      agreedToTerms: opts.agreedToTerms === true,
      expiresAt: new Date(Date.now() + STATE_TTL_MS),
    },
  });

  const state = encodeOAuthState(id);
  const redirectUri = oauthCallbackUrl(opts.provider);
  const authorizeUrl = buildAuthorizeUrl(opts.provider, {
    state,
    redirectUri,
    codeChallenge: pkce.challenge,
  });

  return { authorizeUrl, state, redirectUri, codeChallenge: pkce.challenge, codeVerifier: pkce.verifier };
}

function buildAuthorizeUrl(
  provider: OAuthProvider,
  opts: { state: string; redirectUri: string; codeChallenge: string },
) {
  const { clientId } = providerConfig(provider);
  const redirectUri = encodeURIComponent(opts.redirectUri);
  const state = encodeURIComponent(opts.state);

  switch (provider) {
    case "google":
      return (
        "https://accounts.google.com/o/oauth2/v2/auth" +
        `?client_id=${encodeURIComponent(clientId)}` +
        `&redirect_uri=${redirectUri}` +
        "&response_type=code" +
        "&scope=" +
        encodeURIComponent("openid email profile") +
        `&state=${state}` +
        "&access_type=online" +
        "&prompt=select_account"
      );
    case "x":
      return (
        "https://twitter.com/i/oauth2/authorize" +
        "?response_type=code" +
        `&client_id=${encodeURIComponent(clientId)}` +
        `&redirect_uri=${redirectUri}` +
        "&scope=" +
        encodeURIComponent("tweet.read users.read users.email offline.access") +
        `&state=${state}` +
        `&code_challenge=${encodeURIComponent(opts.codeChallenge)}` +
        "&code_challenge_method=S256"
      );
    case "facebook":
      return (
        "https://www.facebook.com/v21.0/dialog/oauth" +
        `?client_id=${encodeURIComponent(clientId)}` +
        `&redirect_uri=${redirectUri}` +
        `&state=${state}` +
        "&scope=" +
        encodeURIComponent("email,public_profile")
      );
    case "reddit":
      return (
        "https://www.reddit.com/api/v1/authorize" +
        `?client_id=${encodeURIComponent(clientId)}` +
        "&response_type=code" +
        `&state=${state}` +
        `&redirect_uri=${redirectUri}` +
        "&duration=temporary" +
        "&scope=identity"
      );
    case "github":
      return (
        "https://github.com/login/oauth/authorize" +
        `?client_id=${encodeURIComponent(clientId)}` +
        `&redirect_uri=${redirectUri}` +
        `&state=${state}` +
        "&scope=" +
        encodeURIComponent("read:user user:email")
      );
    case "discord":
      return (
        "https://discord.com/api/oauth2/authorize" +
        `?client_id=${encodeURIComponent(clientId)}` +
        `&redirect_uri=${redirectUri}` +
        "&response_type=code" +
        `&state=${state}` +
        "&scope=" +
        encodeURIComponent("identify email")
      );
  }
}

async function readJson(response: Response) {
  const text = await response.text();
  try {
    return text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    return { raw: text };
  }
}

function asString(value: unknown) {
  return typeof value === "string" ? value : "";
}

async function exchangeCode(provider: OAuthProvider, code: string, codeVerifier: string) {
  const { clientId, clientSecret } = providerConfig(provider);
  const redirectUri = oauthCallbackUrl(provider);

  if (provider === "google") {
    const body = new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
    });
    const response = await oauthFetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
    });
    const data = await readJson(response);
    if (!response.ok || !asString(data.access_token)) {
      throw new HttpError(400, "Google sign-in could not be completed. Please try again.", "OAUTH_TOKEN_EXCHANGE_FAILED");
    }
    return asString(data.access_token);
  }

  if (provider === "x") {
    const body = new URLSearchParams({
      code,
      grant_type: "authorization_code",
      redirect_uri: redirectUri,
      code_verifier: codeVerifier,
      client_id: clientId,
    });
    const response = await oauthFetch("https://api.twitter.com/2/oauth2/token", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}`,
      },
      body,
    });
    const data = await readJson(response);
    if (!response.ok || !asString(data.access_token)) {
      throw new HttpError(400, "X sign-in could not be completed. Please try again.", "OAUTH_TOKEN_EXCHANGE_FAILED");
    }
    return asString(data.access_token);
  }

  if (provider === "facebook") {
    const url =
      "https://graph.facebook.com/v21.0/oauth/access_token" +
      `?client_id=${encodeURIComponent(clientId)}` +
      `&redirect_uri=${encodeURIComponent(redirectUri)}` +
      `&client_secret=${encodeURIComponent(clientSecret)}` +
      `&code=${encodeURIComponent(code)}`;
    const response = await oauthFetch(url);
    const data = await readJson(response);
    if (!response.ok || !asString(data.access_token)) {
      throw new HttpError(400, "Facebook sign-in could not be completed. Please try again.", "OAUTH_TOKEN_EXCHANGE_FAILED");
    }
    return asString(data.access_token);
  }

  if (provider === "reddit") {
    const body = new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: redirectUri,
    });
    const response = await oauthFetch("https://www.reddit.com/api/v1/access_token", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}`,
        "User-Agent": OAUTH_USER_AGENT,
      },
      body,
    });
    const data = await readJson(response);
    if (!response.ok || !asString(data.access_token)) {
      throw new HttpError(400, "Reddit sign-in could not be completed. Please try again.", "OAUTH_TOKEN_EXCHANGE_FAILED");
    }
    return asString(data.access_token);
  }

  if (provider === "discord") {
    const body = new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: "authorization_code",
      code,
      redirect_uri: redirectUri,
    });
    const response = await oauthFetch("https://discord.com/api/oauth2/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
    });
    const data = await readJson(response);
    if (!response.ok || !asString(data.access_token)) {
      throw new HttpError(400, "Discord sign-in could not be completed. Please try again.", "OAUTH_TOKEN_EXCHANGE_FAILED");
    }
    return asString(data.access_token);
  }

  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    code,
    redirect_uri: redirectUri,
  });
  const response = await oauthFetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
    body,
  });
  const data = await readJson(response);
  if (!response.ok || !asString(data.access_token)) {
    throw new HttpError(400, "GitHub sign-in could not be completed. Please try again.", "OAUTH_TOKEN_EXCHANGE_FAILED");
  }
  return asString(data.access_token);
}

async function fetchGitHubEmail(accessToken: string, fallback: string | null) {
  if (fallback) return { email: fallback.toLowerCase(), verified: true };
  const response = await oauthFetch("https://api.github.com/user/emails", {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: "application/vnd.github+json",
      "User-Agent": OAUTH_USER_AGENT,
    },
  });
  if (!response.ok) return { email: null, verified: false };
  const payload = (await response.json()) as Array<{ email?: string; primary?: boolean; verified?: boolean }>;
  if (!Array.isArray(payload)) return { email: null, verified: false };
  const primaryVerified = payload.find((item) => item.primary && item.verified && item.email);
  const anyVerified = payload.find((item) => item.verified && item.email);
  const chosen = primaryVerified || anyVerified;
  return {
    email: chosen?.email ? chosen.email.toLowerCase() : null,
    verified: Boolean(chosen?.verified),
  };
}

export async function fetchOAuthProfile(provider: OAuthProvider, accessToken: string): Promise<OAuthProfile> {
  if (provider === "google") {
    const response = await oauthFetch("https://openidconnect.googleapis.com/v1/userinfo", {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const data = await readJson(response);
    const id = asString(data.sub);
    if (!response.ok || !id) {
      throw new HttpError(400, "Google did not return a usable profile.", "OAUTH_PROFILE_FAILED");
    }
    const email = asString(data.email).toLowerCase() || null;
    return {
      provider,
      providerUserId: id,
      email,
      emailVerified: Boolean(data.email_verified) && Boolean(email),
      name: asString(data.name) || asString(data.given_name) || "Bunny member",
    };
  }

  if (provider === "x") {
    const response = await oauthFetch("https://api.twitter.com/2/users/me?user.fields=confirmed_email,name,username", {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const data = await readJson(response);
    const user = (data.data && typeof data.data === "object" ? data.data : {}) as Record<string, unknown>;
    const id = asString(user.id);
    if (!response.ok || !id) {
      throw new HttpError(400, "X did not return a usable profile.", "OAUTH_PROFILE_FAILED");
    }
    const email = asString(user.confirmed_email).toLowerCase() || null;
    return {
      provider,
      providerUserId: id,
      email,
      emailVerified: Boolean(email),
      name: asString(user.name) || asString(user.username) || "Bunny member",
    };
  }

  if (provider === "facebook") {
    const response = await oauthFetch(
      `https://graph.facebook.com/me?fields=id,name,email&access_token=${encodeURIComponent(accessToken)}`,
    );
    const data = await readJson(response);
    const id = asString(data.id);
    if (!response.ok || !id) {
      throw new HttpError(400, "Facebook did not return a usable profile.", "OAUTH_PROFILE_FAILED");
    }
    const email = asString(data.email).toLowerCase() || null;
    return {
      provider,
      providerUserId: id,
      email,
      emailVerified: Boolean(email),
      name: asString(data.name) || "Bunny member",
    };
  }

  if (provider === "reddit") {
    const response = await oauthFetch("https://oauth.reddit.com/api/v1/me", {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "User-Agent": OAUTH_USER_AGENT,
      },
    });
    const data = await readJson(response);
    const id = asString(data.id);
    if (!response.ok || !id) {
      throw new HttpError(400, "Reddit did not return a usable profile.", "OAUTH_PROFILE_FAILED");
    }
    return {
      provider,
      providerUserId: id,
      email: null,
      emailVerified: false,
      name: asString(data.name) || "Bunny member",
    };
  }

  if (provider === "discord") {
    const response = await oauthFetch("https://discord.com/api/users/@me", {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const data = await readJson(response);
    const id = asString(data.id);
    if (!response.ok || !id) {
      throw new HttpError(400, "Discord did not return a usable profile.", "OAUTH_PROFILE_FAILED");
    }
    const email = asString(data.email).toLowerCase() || null;
    return {
      provider,
      providerUserId: id,
      email,
      emailVerified: Boolean(data.verified) && Boolean(email),
      name: asString(data.global_name) || asString(data.username) || "Bunny member",
    };
  }

  const response = await oauthFetch("https://api.github.com/user", {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: "application/vnd.github+json",
      "User-Agent": OAUTH_USER_AGENT,
    },
  });
  const data = await readJson(response);
  const id = data.id != null ? String(data.id) : "";
  if (!response.ok || !id) {
    throw new HttpError(400, "GitHub did not return a usable profile.", "OAUTH_PROFILE_FAILED");
  }
  const githubEmail = await fetchGitHubEmail(accessToken, asString(data.email).toLowerCase() || null);
  return {
    provider,
    providerUserId: id,
    email: githubEmail.email,
    emailVerified: githubEmail.verified,
    name: asString(data.name) || asString(data.login) || "Bunny member",
  };
}

function placeholderEmail(provider: OAuthProvider, providerUserId: string) {
  const safeId = providerUserId.replace(/[^a-zA-Z0-9._-]/g, "").slice(0, 64) || crypto.randomBytes(8).toString("hex");
  return `${provider}.${safeId}@${OAUTH_PLACEHOLDER_EMAIL_DOMAIN}`;
}

function sanitizeName(name: string) {
  const trimmed = name.replace(/\s+/g, " ").trim().slice(0, 80);
  if (trimmed.length < 2 || containsContactInfo(trimmed)) return "Bunny member";
  return trimmed;
}

async function uniquePlaceholderEmail(provider: OAuthProvider, providerUserId: string) {
  const base = placeholderEmail(provider, providerUserId);
  const existing = await prisma.user.findUnique({ where: { email: base } });
  if (!existing) return base;
  return `${provider}.${providerUserId}.${crypto.randomBytes(4).toString("hex")}@${OAUTH_PLACEHOLDER_EMAIL_DOMAIN}`.toLowerCase();
}

export async function resolveOAuthUser(profile: OAuthProfile, agreedToTerms: boolean) {
  const linked = await prisma.socialAccount.findUnique({
    where: { provider_providerUserId: { provider: profile.provider, providerUserId: profile.providerUserId } },
    include: { user: true },
  });
  if (linked?.user) {
    if (isDeletedAccount(linked.user)) {
      throw new HttpError(401, "This social account is no longer available. Please create a new Bunny account.");
    }
    const { refreshAccountRestriction, accountRestriction } = await import("./enforcement.js");
    const linkedUser = await refreshAccountRestriction(linked.user);
    const linkedRestriction = accountRestriction(linkedUser);
    if (linkedRestriction.blocked) {
      throw new HttpError(403, linkedRestriction.message, linkedRestriction.code);
    }
    return { user: linked.user, created: false };
  }

  if (profile.email && profile.emailVerified) {
    const existing = await prisma.user.findUnique({ where: { email: profile.email } });
    if (existing) {
      if (isDeletedAccount(existing)) {
        throw new HttpError(401, "This social account is no longer available. Please create a new Bunny account.");
      }
      const { refreshAccountRestriction, accountRestriction } = await import("./enforcement.js");
      const current = await refreshAccountRestriction(existing);
      const restriction = accountRestriction(current);
      if (restriction.blocked) {
        throw new HttpError(403, restriction.message, restriction.code);
      }
      await prisma.socialAccount.create({
        data: {
          userId: existing.id,
          provider: profile.provider,
          providerUserId: profile.providerUserId,
          email: profile.email,
        },
      });
      if (!existing.emailVerified) {
        const updated = await prisma.user.update({
          where: { id: existing.id },
          data: { emailVerified: true, emailVerifiedAt: new Date() },
        });
        return { user: updated, created: false };
      }
      return { user: existing, created: false };
    }
  } else if (profile.email) {
    const existing = await prisma.user.findUnique({ where: { email: profile.email } });
    if (existing) {
      throw new HttpError(
        409,
        "An account with that email already exists. Sign in with email and password, then try again.",
        "OAUTH_EMAIL_UNVERIFIED",
      );
    }
  }

  if (!agreedToTerms) {
    throw new HttpError(
      400,
      "Please agree to the Terms of Service and Privacy Policy to create an account.",
      "OAUTH_TERMS_REQUIRED",
    );
  }
  if (!(await getAllowNewSignups())) {
    throw new HttpError(403, "New signups are currently closed", "SIGNUPS_CLOSED");
  }

  const email =
    profile.email && profile.emailVerified
      ? profile.email
      : await uniquePlaceholderEmail(profile.provider, profile.providerUserId);
  const emailVerified = Boolean(profile.email && profile.emailVerified);
  const user = await prisma.user.create({
    data: {
      email,
      passwordHash: await bcrypt.hash(crypto.randomBytes(32).toString("hex"), 10),
      name: sanitizeName(profile.name),
      emailVerified,
      emailVerifiedAt: emailVerified ? new Date() : null,
      socialAccounts: {
        create: {
          provider: profile.provider,
          providerUserId: profile.providerUserId,
          email: profile.email || "",
        },
      },
    },
  });
  return { user, created: true };
}

export async function peekOAuthState(provider: OAuthProvider, rawState: string) {
  const id = decodeOAuthState(rawState);
  if (!id) return null;
  const row = await prisma.oAuthState.findUnique({ where: { id } });
  if (!row || row.provider !== provider) return null;
  const parsed = parseOAuthMode(row.mode);
  return { ...row, mode: parsed.mode, pollId: parsed.pollId };
}

export async function discardOAuthState(id: string) {
  await prisma.oAuthState.delete({ where: { id } }).catch(() => undefined);
}

export async function consumeOAuthState(provider: OAuthProvider, rawState: string) {
  const id = decodeOAuthState(rawState);
  if (!id) {
    throw new HttpError(400, "This sign-in link is invalid or has expired. Please try again.", "OAUTH_STATE_INVALID");
  }
  const row = await prisma.oAuthState.findUnique({ where: { id } });
  if (!row || row.provider !== provider || row.expiresAt.getTime() < Date.now()) {
    if (row) await prisma.oAuthState.delete({ where: { id: row.id } }).catch(() => undefined);
    throw new HttpError(400, "This sign-in link is invalid or has expired. Please try again.", "OAUTH_STATE_INVALID");
  }
  await prisma.oAuthState.delete({ where: { id: row.id } });
  const parsed = parseOAuthMode(row.mode);
  return { ...row, mode: parsed.mode, pollId: parsed.pollId };
}

export async function completeOAuthCallback(opts: {
  provider: OAuthProvider;
  code: string;
  state: string;
}) {
  const stored = await consumeOAuthState(opts.provider, opts.state);
  const accessToken = await exchangeCode(opts.provider, opts.code, stored.codeVerifier);
  const profile = await fetchOAuthProfile(opts.provider, accessToken);
  const { user } = await resolveOAuthUser(profile, stored.agreedToTerms);
  const exchangeCodeValue = await issueAuthToken(user.id, "oauth_exchange", 5 / 60);
  return { user, exchangeCode: exchangeCodeValue, stored };
}

export function oauthFrontendRedirect(opts: {
  webOrigin: string;
  redirectPath: string;
  code?: string;
  error?: string;
  mode?: string;
}) {
  const mobileRedirect = opts.redirectPath.startsWith("bunny://") || opts.redirectPath.startsWith("exp://");
  const target = mobileRedirect
    ? new URL(opts.redirectPath)
    : new URL("/oauth/callback", opts.webOrigin.startsWith("bunny:") || opts.webOrigin.startsWith("exp:") ? env.webUrl : opts.webOrigin);
  if (opts.code) target.searchParams.set("code", opts.code);
  if (opts.error) target.searchParams.set("error", opts.error);
  if (opts.redirectPath && !mobileRedirect) {
    target.searchParams.set("redirect", opts.redirectPath);
  }
  if (opts.mode) target.searchParams.set("mode", opts.mode);
  return target.toString();
}

export function isPlaceholderOAuthEmail(email: string) {
  return email.endsWith(`@${OAUTH_PLACEHOLDER_EMAIL_DOMAIN}`);
}

export async function userHasSocialAccount(userId: string) {
  const count = await prisma.socialAccount.count({ where: { userId } });
  return count > 0;
}

export type { User };

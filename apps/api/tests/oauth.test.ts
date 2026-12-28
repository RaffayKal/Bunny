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
process.env.APP_URL = "http://localhost:5173";
process.env.API_URL = "http://localhost:4000";
process.env.GOOGLE_CLIENT_ID = "google-client";
process.env.GOOGLE_CLIENT_SECRET = "google-secret";
process.env.X_CLIENT_ID = "x-client";
process.env.X_CLIENT_SECRET = "x-secret";
process.env.FACEBOOK_CLIENT_ID = "facebook-client";
process.env.FACEBOOK_CLIENT_SECRET = "facebook-secret";
process.env.REDDIT_CLIENT_ID = "reddit-client";
process.env.REDDIT_CLIENT_SECRET = "reddit-secret";
process.env.GITHUB_CLIENT_ID = "github-client";
process.env.GITHUB_CLIENT_SECRET = "github-secret";
process.env.DISCORD_CLIENT_ID = "discord-client";
process.env.DISCORD_CLIENT_SECRET = "discord-secret";

const { createApp } = await import("../src/app.ts");
const { prisma } = await import("../src/db.ts");
const { setOAuthFetchForTests } = await import("../src/lib/oauth.ts");

const app = createApp();
const RUN = `${Date.now()}`;

type MockProfile = {
  token?: string;
  profile: Record<string, unknown>;
  emails?: Array<{ email: string; primary?: boolean; verified?: boolean }>;
  userAgentSeen?: string[];
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function installProviderMock(provider: string, mock: MockProfile) {
  setOAuthFetchForTests(async (input, init) => {
    const url = String(input);
    const headers = new Headers(init?.headers);
    if (url.includes("oauth2.googleapis.com/token") || url.includes("openidconnect.googleapis.com")) {
      if (url.includes("/token")) return jsonResponse({ access_token: mock.token || "google-token" });
      return jsonResponse(mock.profile);
    }
    if (url.includes("api.twitter.com/2/oauth2/token") || url.includes("api.twitter.com/2/users/me")) {
      if (url.includes("/token")) return jsonResponse({ access_token: mock.token || "x-token" });
      return jsonResponse({ data: mock.profile });
    }
    if (url.includes("graph.facebook.com")) {
      if (url.includes("/oauth/access_token")) return jsonResponse({ access_token: mock.token || "facebook-token" });
      return jsonResponse(mock.profile);
    }
    if (url.includes("reddit.com")) {
      mock.userAgentSeen?.push(headers.get("User-Agent") || "");
      if (url.includes("/access_token")) return jsonResponse({ access_token: mock.token || "reddit-token" });
      return jsonResponse(mock.profile);
    }
    if (url.includes("github.com")) {
      mock.userAgentSeen?.push(headers.get("User-Agent") || "");
      if (url.includes("/login/oauth/access_token")) return jsonResponse({ access_token: mock.token || "github-token" });
      if (url.includes("/user/emails")) return jsonResponse(mock.emails || []);
      return jsonResponse(mock.profile);
    }
    if (url.includes("discord.com")) {
      if (url.includes("/oauth2/token")) return jsonResponse({ access_token: mock.token || "discord-token" });
      return jsonResponse(mock.profile);
    }
    throw new Error(`Unexpected OAuth fetch for ${provider}: ${url}`);
  });
}

async function startProvider(provider: string, query: Record<string, string> = {}) {
  const res = await request(app)
    .get(`/api/auth/oauth/${provider}/start`)
    .query({ format: "json", origin: "http://localhost:5173", agreedToTerms: "true", ...query });
  return res;
}

function oauthFrontendUrlFromHtml(html: string) {
  const match = html.match(/window\.location\.replace\(("(?:\\.|[^"\\])*")\)/);
  expect(match).toBeTruthy();
  return new URL(JSON.parse(match![1]) as string);
}

function expectOAuthHtmlHandoff(res: { status: number; headers: Record<string, string>; text: string }) {
  expect(res.status).toBe(200);
  expect(res.headers["content-type"]).toMatch(/text\/html;\s*charset=utf-8/i);
  expect(res.headers["cache-control"]).toBe("no-store");
  expect(res.headers["referrer-policy"]).toBe("no-referrer");
  expect(res.headers["content-security-policy"]).toBe(
    "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'",
  );
  expect(res.text).toContain("Finishing sign-in…");
  expect(res.text).toContain("Continue to Bunny");
  expect(res.text).toContain("window.location.replace(");
  expect(res.headers.location).toBeUndefined();
  return oauthFrontendUrlFromHtml(res.text);
}

async function finishOAuth(provider: string, mock: MockProfile, query: Record<string, string> = {}) {
  installProviderMock(provider, mock);
  const started = await startProvider(provider, query);
  expect(started.status).toBe(200);
  const callback = await request(app)
    .get(`/api/auth/oauth/${provider}/callback`)
    .query({ code: "auth-code", state: started.body.state });
  const location = expectOAuthHtmlHandoff(callback);
  expect(location.pathname).toBe("/oauth/callback");
  const code = location.searchParams.get("code");
  expect(code).toBeTruthy();
  const exchanged = await request(app).post("/api/auth/oauth/exchange").send({ code });
  return { started, callback, location, exchanged };
}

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
  return res.body as { token: string; user: { id: string; email: string } };
}

describe("Social OAuth sign-in", () => {
  beforeAll(async () => {
    execSync("npx prisma db push --skip-generate --accept-data-loss", {
      cwd: path.resolve(root, ".."),
      env: { ...process.env, DATABASE_URL: "file:./test.db" },
      stdio: "pipe",
    });
  });

  afterEach(() => {
    setOAuthFetchForTests(null);
  });

  it("lists configured providers without exposing secrets", async () => {
    const res = await request(app).get("/api/auth/providers");
    expect(res.status).toBe(200);
    expect(res.body.providers).toHaveLength(6);
    expect(res.body.providers.every((item: { enabled: boolean }) => item.enabled)).toBe(true);
    expect(JSON.stringify(res.body)).not.toContain("google-secret");
  });

  it("builds start redirects with state for every provider and PKCE for X", async () => {
    for (const provider of ["google", "x", "facebook", "reddit", "github", "discord"] as const) {
      const res = await request(app)
        .get(`/api/auth/oauth/${provider}/start`)
        .query({ origin: "http://localhost:5173", redirect: "/membership", agreedToTerms: "true" });
      expect(res.status).toBe(302);
      const location = new URL(res.headers.location);
      expect(location.searchParams.get("state")).toBeTruthy();
      expect(location.searchParams.get("redirect_uri")).toBe(
        `http://localhost:4000/api/auth/oauth/${provider}/callback`,
      );
      if (provider === "x") {
        expect(location.searchParams.get("code_challenge_method")).toBe("S256");
        expect(location.searchParams.get("code_challenge")).toBeTruthy();
      }
      if (provider === "google") expect(location.hostname).toBe("accounts.google.com");
      if (provider === "facebook") expect(location.hostname).toBe("www.facebook.com");
      if (provider === "reddit") expect(location.hostname).toBe("www.reddit.com");
      if (provider === "github") expect(location.hostname).toBe("github.com");
      if (provider === "discord") expect(location.hostname).toBe("discord.com");
    }
  });

  it("creates a new Google user and signs them in", async () => {
    const { exchanged } = await finishOAuth("google", {
      profile: {
        sub: `google-${RUN}`,
        email: `google-${RUN}@example.com`,
        email_verified: true,
        name: "Google User",
      },
    });
    expect(exchanged.status).toBe(200);
    expect(exchanged.body.user.email).toBe(`google-${RUN}@example.com`);
    expect(exchanged.body.user.emailVerified).toBe(true);
    expect(exchanged.body.token).toBeTruthy();
    const linked = await prisma.socialAccount.findUnique({
      where: { provider_providerUserId: { provider: "google", providerUserId: `google-${RUN}` } },
    });
    expect(linked?.userId).toBe(exchanged.body.user.id);
  });

  it("signs in an existing linked X account and creates a placeholder email when X omits email", async () => {
    const first = await finishOAuth("x", {
      profile: { id: `x-${RUN}`, name: "X User", username: "xuser" },
    });
    expect(first.exchanged.status).toBe(200);
    expect(first.exchanged.body.user.email).toContain("@oauth.bunny.invalid");

    const second = await finishOAuth("x", {
      profile: { id: `x-${RUN}`, name: "X User", username: "xuser" },
    });
    expect(second.exchanged.status).toBe(200);
    expect(second.exchanged.body.user.id).toBe(first.exchanged.body.user.id);
  });

  it("creates a Reddit user without an email and sends the required User-Agent", async () => {
    const seen: string[] = [];
    const { exchanged } = await finishOAuth("reddit", {
      profile: { id: `reddit-${RUN}`, name: "redditor" },
      userAgentSeen: seen,
    });
    expect(exchanged.status).toBe(200);
    expect(exchanged.body.user.email).toContain("reddit.");
    expect(exchanged.body.user.email).toContain("@oauth.bunny.invalid");
    expect(seen.some((value) => value.includes("BunnyApp"))).toBe(true);
  });

  it("looks up GitHub emails when the primary email is private", async () => {
    const { exchanged } = await finishOAuth("github", {
      profile: { id: `gh-${RUN}`, login: "octocat", name: "Octocat", email: null },
      emails: [
        { email: "hidden@example.com", primary: false, verified: true },
        { email: `github-${RUN}@example.com`, primary: true, verified: true },
      ],
    });
    expect(exchanged.status).toBe(200);
    expect(exchanged.body.user.email).toBe(`github-${RUN}@example.com`);
  });

  it("creates a new Discord user and signs them in", async () => {
    const { exchanged } = await finishOAuth("discord", {
      profile: {
        id: `discord-${RUN}`,
        username: "bunnydiscord",
        global_name: "Discord User",
        email: `discord-${RUN}@example.com`,
        verified: true,
      },
    });
    expect(exchanged.status).toBe(200);
    expect(exchanged.body.user.email).toBe(`discord-${RUN}@example.com`);
  });

  it("links a verified Facebook email to an existing Bunny user", async () => {
    const existing = await signup(`facebook-link-${RUN}@example.com`, "Linked Member");
    const { exchanged } = await finishOAuth("facebook", {
      profile: { id: `fb-${RUN}`, name: "Linked Member", email: `facebook-link-${RUN}@example.com` },
    });
    expect(exchanged.status).toBe(200);
    expect(exchanged.body.user.id).toBe(existing.user.id);
    const linked = await prisma.socialAccount.findUnique({
      where: { provider_providerUserId: { provider: "facebook", providerUserId: `fb-${RUN}` } },
    });
    expect(linked?.userId).toBe(existing.user.id);
  });

  it("rejects tampered or missing OAuth state", async () => {
    const started = await startProvider("google");
    expect(started.status).toBe(200);
    const tampered = await request(app)
      .get("/api/auth/oauth/google/callback")
      .query({ code: "auth-code", state: `${started.body.state}ff` });
    const tamperedLocation = expectOAuthHtmlHandoff(tampered);
    expect(tamperedLocation.searchParams.get("error")).toBeTruthy();

    const missing = await request(app).get("/api/auth/oauth/google/callback").query({ code: "auth-code" });
    const missingLocation = expectOAuthHtmlHandoff(missing);
    expect(missingLocation.searchParams.get("error")).toBeTruthy();
  });

  it("returns a friendly error when a provider is not configured", async () => {
    const previousId = process.env.GOOGLE_CLIENT_ID;
    const previousSecret = process.env.GOOGLE_CLIENT_SECRET;
    process.env.GOOGLE_CLIENT_ID = "";
    process.env.GOOGLE_CLIENT_SECRET = "";
    try {
      const listed = await request(app).get("/api/auth/providers");
      const google = listed.body.providers.find((item: { id: string }) => item.id === "google");
      expect(google.enabled).toBe(false);

      const jsonStart = await request(app)
        .get("/api/auth/oauth/google/start")
        .query({ format: "json", origin: "http://localhost:5173" });
      expect(jsonStart.status).toBe(400);
      expect(jsonStart.body.code).toBe("OAUTH_PROVIDER_UNCONFIGURED");
      expect(jsonStart.body.error).toMatch(/not available yet/i);

      const redirectStart = await request(app)
        .get("/api/auth/oauth/google/start")
        .query({ origin: "http://localhost:5173" });
      const startErrorLocation = expectOAuthHtmlHandoff(redirectStart);
      expect(startErrorLocation.searchParams.get("error")).toBeTruthy();
      expect(redirectStart.status).not.toBe(500);
    } finally {
      process.env.GOOGLE_CLIENT_ID = previousId;
      process.env.GOOGLE_CLIENT_SECRET = previousSecret;
    }
  });

  it("rejects unsafe redirect targets", async () => {
    const started = await startProvider("google", { redirect: "https://evil.example/phish" });
    expect(started.status).toBe(200);
    installProviderMock("google", {
      profile: {
        sub: `google-safe-${RUN}`,
        email: `google-safe-${RUN}@example.com`,
        email_verified: true,
        name: "Safe Redirect",
      },
    });
    const callback = await request(app)
      .get("/api/auth/oauth/google/callback")
      .query({ code: "auth-code", state: started.body.state });
    const location = expectOAuthHtmlHandoff(callback);
    expect(location.origin).toBe("http://localhost:5173");
    expect(location.searchParams.get("redirect")).toBe("/");
  });

  it("completes popup OAuth through pollId without navigating back to the web app", async () => {
    const pollId = "a1b2c3d4e5f60718293a4b5c6d7e8f90";
    installProviderMock("google", {
      profile: {
        sub: `google-poll-${RUN}`,
        email: `google-poll-${RUN}@example.com`,
        email_verified: true,
        name: "Poll User",
      },
    });

    const pending = await request(app).get("/api/auth/oauth/poll").query({ id: pollId });
    expect(pending.status).toBe(200);
    expect(pending.headers["cache-control"]).toMatch(/no-store/);
    expect(pending.body).toEqual({ status: "pending" });

    const started = await startProvider("google", { pollId, redirect: "/membership", mode: "signup" });
    expect(started.status).toBe(200);

    const callback = await request(app)
      .get("/api/auth/oauth/google/callback")
      .query({ code: "auth-code", state: started.body.state });
    expect(callback.status).toBe(200);
    expect(callback.headers["content-type"]).toMatch(/text\/html;\s*charset=utf-8/i);
    expect(callback.headers["cache-control"]).toBe("no-store");
    expect(callback.headers["referrer-policy"]).toBe("no-referrer");
    expect(callback.headers["content-security-policy"]).toBe(
      "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'",
    );
    expect(callback.headers.location).toBeUndefined();
    expect(callback.text).toContain("You're signed in!");
    expect(callback.text).toContain("window.close()");
    expect(callback.text).toContain("Close &amp; return to Bunny");
    expect(callback.text).not.toContain("playbunny.app/oauth/callback");
    expect(callback.text).not.toContain("/oauth/callback");
    expect(callback.text).not.toContain("window.location.replace(");

    const ready = await request(app).get("/api/auth/oauth/poll").query({ id: pollId });
    expect(ready.status).toBe(200);
    expect(ready.body.status).toBe("ready");
    expect(ready.body.code).toBeTruthy();
    expect(ready.body.redirect).toBe("/membership");
    expect(ready.body.mode).toBe("signup");

    const replay = await request(app).get("/api/auth/oauth/poll").query({ id: pollId });
    expect(replay.status).toBe(200);
    expect(replay.body).toEqual({ status: "pending" });

    const exchanged = await request(app).post("/api/auth/oauth/exchange").send({ code: ready.body.code });
    expect(exchanged.status).toBe(200);
    expect(exchanged.body.token).toBeTruthy();
    expect(exchanged.body.user.email).toBe(`google-poll-${RUN}@example.com`);

    const errorPollId = "ffeeddccbbaa99887766554433221100";
    const errorStarted = await startProvider("google", { pollId: errorPollId });
    expect(errorStarted.status).toBe(200);
    const cancelled = await request(app)
      .get("/api/auth/oauth/google/callback")
      .query({ error: "access_denied", state: errorStarted.body.state });
    expect(cancelled.status).toBe(200);
    expect(cancelled.text).toContain("window.close()");
    expect(cancelled.text).toContain("Google sign-in was cancelled.");
    expect(cancelled.text).not.toContain("/oauth/callback");
    expect(cancelled.text).not.toContain("window.location.replace(");

    const errorPoll = await request(app).get("/api/auth/oauth/poll").query({ id: errorPollId });
    expect(errorPoll.status).toBe(200);
    expect(errorPoll.body.status).toBe("error");
    expect(errorPoll.body.error).toMatch(/cancelled/i);

    const invalid = await request(app).get("/api/auth/oauth/poll").query({ id: "not-a-poll-id" });
    expect(invalid.status).toBe(400);
  });

  it("returns a 200 HTML handoff that keeps the OAuth callback inside the current tab", async () => {
    installProviderMock("google", {
      profile: {
        sub: `google-handoff-${RUN}`,
        email: `google-handoff-${RUN}@example.com`,
        email_verified: true,
        name: "Handoff User",
      },
    });
    const started = await startProvider("google");
    expect(started.status).toBe(200);
    const callback = await request(app)
      .get("/api/auth/oauth/google/callback")
      .query({ code: "auth-code", state: started.body.state });
    const location = expectOAuthHtmlHandoff(callback);
    expect(location.pathname).toBe("/oauth/callback");
    expect(location.searchParams.get("code")).toBeTruthy();
    expect(callback.text).toContain(`href="${location.toString().replace(/&/g, "&amp;")}"`);
    expect(callback.text).toContain(
      `window.location.replace(${JSON.stringify(location.toString()).replace(/&/g, "\\u0026")})`,
    );
    expect(callback.text).toContain("setTimeout(function(){window.location.replace(");
  });

  it("cleans up linked social accounts when Command Center deletes a user", async () => {
    const owner = await signup(`oauth-admin-${RUN}@example.com`, "OAuth Admin");
    await prisma.user.update({ where: { id: owner.user.id }, data: { isAdmin: true } });
    const { exchanged } = await finishOAuth("google", {
      profile: {
        sub: `google-delete-${RUN}`,
        email: `google-delete-${RUN}@example.com`,
        email_verified: true,
        name: "Delete Social",
      },
    });
    expect(exchanged.status).toBe(200);
    const userId = exchanged.body.user.id as string;
    expect(await prisma.socialAccount.count({ where: { userId } })).toBe(1);

    const deleted = await request(app)
      .delete(`/api/admin/users/${userId}`)
      .set("Authorization", `Bearer ${owner.token}`);
    expect(deleted.status).toBe(200);
    expect(await prisma.user.findUnique({ where: { id: userId } })).toBeNull();
    expect(await prisma.socialAccount.count({ where: { userId } })).toBe(0);
  });
});

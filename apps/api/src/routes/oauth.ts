import { Router, type Response } from "express";
import { z } from "zod";
import { asyncHandler, HttpError, routeParam } from "../lib/http.js";
import { authRateLimit } from "../lib/rateLimit.js";
import {
  completeOAuthCallback,
  createOAuthStart,
  isOAuthProvider,
  listOAuthProviders,
  oauthFrontendRedirect,
  oauthProviderLabel,
  resolveRedirectPath,
  resolveWebOrigin,
  type OAuthProvider,
} from "../lib/oauth.js";
import { consumeAuthToken } from "../lib/tokens.js";
import { toSessionUser } from "../lib/users.js";
import { signToken } from "../middleware/auth.js";

export const oauthRouter = Router();

function queryString(value: unknown) {
  return typeof value === "string" ? value : "";
}

function parseProvider(raw: string): OAuthProvider {
  if (!isOAuthProvider(raw)) {
    throw new HttpError(400, "Unknown sign-in provider", "OAUTH_PROVIDER_UNKNOWN");
  }
  return raw;
}

function escapeHtmlAttribute(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function safeJsonForScript(value: string) {
  return JSON.stringify(value).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026");
}

function sendOAuthFrontendRedirect(res: Response, targetUrl: string) {
  if (!/^https?:\/\//i.test(targetUrl)) {
    res.redirect(targetUrl);
    return;
  }

  const href = escapeHtmlAttribute(targetUrl);
  const safeJsonUrl = safeJsonForScript(targetUrl);
  res.status(200);
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'",
  );
  res.send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Finishing sign-in…</title>
  <style>body{font-family:sans-serif;display:flex;min-height:100vh;align-items:center;justify-content:center;margin:0;background:#fff;color:#111}main{text-align:center;padding:1.5rem}a{display:inline-block;margin-top:1rem}</style>
</head>
<body>
  <main>
    <p>Finishing sign-in…</p>
    <a href="${href}">Continue to Bunny</a>
  </main>
  <script>setTimeout(function(){window.location.replace(${safeJsonUrl});},0);</script>
</body>
</html>`);
}

oauthRouter.get(
  "/providers",
  asyncHandler(async (_req, res) => {
    res.json({ providers: listOAuthProviders() });
  }),
);

oauthRouter.get(
  "/oauth/:provider/start",
  authRateLimit,
  asyncHandler(async (req, res) => {
    const provider = parseProvider(routeParam(req.params.provider));
    const mode = queryString(req.query.mode) === "signup" ? "signup" : "signin";
    const origin = resolveWebOrigin(queryString(req.query.origin) || req.get("origin") || undefined);
    const redirect = resolveRedirectPath(queryString(req.query.redirect) || undefined, mode);
    const agreedToTerms = queryString(req.query.agreedToTerms) === "true" || queryString(req.query.agreedToTerms) === "1";
    const wantsJson = (req.get("accept") || "").includes("application/json") || queryString(req.query.format) === "json";

    try {
      const started = await createOAuthStart({
        provider,
        redirect,
        origin,
        mode,
        agreedToTerms,
      });
      if (wantsJson) {
        res.json({
          url: started.authorizeUrl,
          state: started.state,
          redirectUri: started.redirectUri,
        });
        return;
      }
      res.redirect(started.authorizeUrl);
    } catch (error) {
      if (wantsJson) throw error;
      const message =
        error instanceof HttpError
          ? error.message
          : `${oauthProviderLabel(provider)} sign-in is not available yet. Please use email and password.`;
      sendOAuthFrontendRedirect(
        res,
        oauthFrontendRedirect({
          webOrigin: origin,
          redirectPath: redirect,
          error: message,
          mode,
        }),
      );
    }
  }),
);

oauthRouter.get(
  "/oauth/:provider/callback",
  authRateLimit,
  asyncHandler(async (req, res) => {
    const provider = parseProvider(routeParam(req.params.provider));
    const origin = resolveWebOrigin(queryString(req.query.origin) || undefined);
    const fallbackRedirect = oauthFrontendRedirect({
      webOrigin: origin,
      redirectPath: "/login",
      error: `${oauthProviderLabel(provider)} sign-in was cancelled or could not be completed.`,
    });

    const providerError = queryString(req.query.error);
    if (providerError) {
      const cancelled = providerError === "access_denied";
      sendOAuthFrontendRedirect(
        res,
        oauthFrontendRedirect({
          webOrigin: origin,
          redirectPath: "/login",
          error: cancelled
            ? `${oauthProviderLabel(provider)} sign-in was cancelled.`
            : `${oauthProviderLabel(provider)} sign-in could not be completed. Please try again.`,
        }),
      );
      return;
    }

    const code = queryString(req.query.code);
    const state = queryString(req.query.state);
    if (!code || !state) {
      sendOAuthFrontendRedirect(res, fallbackRedirect);
      return;
    }

    try {
      const completed = await completeOAuthCallback({ provider, code, state });
      sendOAuthFrontendRedirect(
        res,
        oauthFrontendRedirect({
          webOrigin: completed.stored.webOrigin || origin,
          redirectPath: completed.stored.redirectPath,
          code: completed.exchangeCode,
          mode: completed.stored.mode,
        }),
      );
    } catch (error) {
      const message =
        error instanceof HttpError
          ? error.message
          : `${oauthProviderLabel(provider)} sign-in could not be completed. Please try again.`;
      sendOAuthFrontendRedirect(
        res,
        oauthFrontendRedirect({
          webOrigin: origin,
          redirectPath: "/login",
          error: message,
        }),
      );
    }
  }),
);

oauthRouter.post(
  "/oauth/exchange",
  authRateLimit,
  asyncHandler(async (req, res) => {
    const body = z.object({ code: z.string().min(10) }).parse(req.body);
    const user = await consumeAuthToken(body.code, "oauth_exchange");
    const { refreshAccountRestriction, accountRestriction } = await import("../lib/enforcement.js");
    const current = await refreshAccountRestriction(user);
    const restriction = accountRestriction(current);
    if (restriction.blocked) {
      throw new HttpError(403, restriction.message, restriction.code);
    }
    res.json({ token: signToken(current.id, current.tokenVersion), user: await toSessionUser(current) });
  }),
);

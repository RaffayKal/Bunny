import { Router, type Response } from "express";
import { z } from "zod";
import { asyncHandler, HttpError, routeParam } from "../lib/http.js";
import { authRateLimit } from "../lib/rateLimit.js";
import {
  completeOAuthCallback,
  consumeOAuthPollResult,
  createOAuthStart,
  discardOAuthState,
  isOAuthProvider,
  isValidOAuthPollId,
  listOAuthProviders,
  oauthFrontendRedirect,
  oauthProviderLabel,
  peekOAuthState,
  resolveRedirectPath,
  resolveWebOrigin,
  storeOAuthPollResult,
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

function parseOptionalPollId(raw: string) {
  if (!raw) return undefined;
  if (!isValidOAuthPollId(raw)) {
    throw new HttpError(400, "Invalid sign-in poll id", "OAUTH_POLL_INVALID");
  }
  return raw;
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function escapeHtmlAttribute(value: string) {
  return escapeHtml(value);
}

function safeJsonForScript(value: string) {
  return JSON.stringify(value).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026");
}

function setOAuthHtmlHeaders(res: Response) {
  res.status(200);
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'",
  );
}

function sendOAuthFrontendRedirect(res: Response, targetUrl: string) {
  if (!/^https?:\/\//i.test(targetUrl)) {
    res.redirect(targetUrl);
    return;
  }

  const href = escapeHtmlAttribute(targetUrl);
  const safeJsonUrl = safeJsonForScript(targetUrl);
  setOAuthHtmlHeaders(res);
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

function sendOAuthPollPage(res: Response, opts: { ok: boolean; message: string }) {
  const title = opts.ok ? "You're signed in!" : opts.message;
  const heading = escapeHtml(title);
  setOAuthHtmlHeaders(res);
  res.send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${heading}</title>
  <style>
    body{font-family:Georgia,serif;display:flex;min-height:100vh;align-items:center;justify-content:center;margin:0;background:#fff7fb;color:#3f1024}
    main{max-width:28rem;text-align:center;padding:2rem 1.5rem;background:#fff;border:1px solid #f3c6d8;border-radius:24px;box-shadow:0 12px 40px rgba(212,20,106,.08)}
    h1{margin:0 0 .75rem;color:#d4146a;font-size:1.6rem}
    p{margin:0 0 1.25rem;line-height:1.5;color:#6b3a4d}
    button{appearance:none;border:0;border-radius:999px;background:#d4146a;color:#fff;font:inherit;font-weight:700;padding:.8rem 1.2rem;cursor:pointer}
  </style>
</head>
<body>
  <main>
    <h1>${heading}</h1>
    <p>Returning to Bunny… If this tab doesn't close automatically, tap X or Back to return to Bunny.</p>
    <button type="button" id="close-btn">Close &amp; return to Bunny</button>
  </main>
  <script>
    try { window.close(); } catch (e) {}
    setTimeout(function(){ try { window.close(); } catch (e) {} }, 150);
    var closeBtn = document.getElementById("close-btn");
    if (closeBtn) closeBtn.addEventListener("click", function(){ window.close(); });
  </script>
</body>
</html>`);
}

async function finishOAuthPoll(
  res: Response,
  opts: {
    pollId: string;
    webOrigin: string;
    ok: boolean;
    message: string;
    exchangeCode?: string;
    redirectPath?: string;
    mode?: string;
  },
) {
  await storeOAuthPollResult({
    pollId: opts.pollId,
    webOrigin: opts.webOrigin,
    exchangeCode: opts.ok ? opts.exchangeCode : undefined,
    redirectPath: opts.ok ? opts.redirectPath : undefined,
    mode: opts.ok ? opts.mode : undefined,
    errorMessage: opts.ok ? undefined : opts.message,
  });
  sendOAuthPollPage(res, { ok: opts.ok, message: opts.message });
}

oauthRouter.get(
  "/providers",
  asyncHandler(async (_req, res) => {
    res.json({ providers: listOAuthProviders() });
  }),
);

oauthRouter.get(
  "/oauth/poll",
  asyncHandler(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const id = queryString(req.query.id);
    if (!isValidOAuthPollId(id)) {
      throw new HttpError(400, "Invalid sign-in poll id", "OAUTH_POLL_INVALID");
    }
    res.json(await consumeOAuthPollResult(id));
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
    const pollId = parseOptionalPollId(queryString(req.query.pollId));

    try {
      const started = await createOAuthStart({
        provider,
        redirect,
        origin,
        mode,
        agreedToTerms,
        pollId,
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
      if (pollId) {
        await finishOAuthPoll(res, {
          pollId,
          webOrigin: origin,
          ok: false,
          message,
        });
        return;
      }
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
    const fallbackMessage = `${oauthProviderLabel(provider)} sign-in was cancelled or could not be completed.`;
    const fallbackRedirect = oauthFrontendRedirect({
      webOrigin: origin,
      redirectPath: "/login",
      error: fallbackMessage,
    });
    const peeked = await peekOAuthState(provider, queryString(req.query.state));
    const pollId = peeked?.pollId || undefined;
    const webOrigin = peeked?.webOrigin || origin;

    const providerError = queryString(req.query.error);
    if (providerError) {
      const cancelled = providerError === "access_denied";
      const message = cancelled
        ? `${oauthProviderLabel(provider)} sign-in was cancelled.`
        : `${oauthProviderLabel(provider)} sign-in could not be completed. Please try again.`;
      if (pollId) {
        if (peeked) await discardOAuthState(peeked.id);
        await finishOAuthPoll(res, { pollId, webOrigin, ok: false, message });
        return;
      }
      sendOAuthFrontendRedirect(
        res,
        oauthFrontendRedirect({
          webOrigin: origin,
          redirectPath: "/login",
          error: message,
        }),
      );
      return;
    }

    const code = queryString(req.query.code);
    const state = queryString(req.query.state);
    if (!code || !state) {
      if (pollId) {
        if (peeked) await discardOAuthState(peeked.id);
        await finishOAuthPoll(res, { pollId, webOrigin, ok: false, message: fallbackMessage });
        return;
      }
      sendOAuthFrontendRedirect(res, fallbackRedirect);
      return;
    }

    try {
      const completed = await completeOAuthCallback({ provider, code, state });
      if (completed.stored.pollId) {
        await finishOAuthPoll(res, {
          pollId: completed.stored.pollId,
          webOrigin: completed.stored.webOrigin || origin,
          ok: true,
          message: "You're signed in!",
          exchangeCode: completed.exchangeCode,
          redirectPath: completed.stored.redirectPath,
          mode: completed.stored.mode,
        });
        return;
      }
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
      if (pollId) {
        await finishOAuthPoll(res, { pollId, webOrigin, ok: false, message });
        return;
      }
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

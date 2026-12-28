import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { currencyForCountry, isSupportedCountry } from "@bunny/shared";
import { assertNoContactInfo } from "../lib/contactFilter.js";
import { prisma } from "../db.js";
import { env, shouldAutoVerifyEmail } from "../env.js";
import { sendEmail } from "../lib/email.js";
import { asyncHandler, HttpError } from "../lib/http.js";
import { authRateLimit, passwordResetRateLimit, signupRateLimit } from "../lib/rateLimit.js";
import { getAllowNewSignups } from "../lib/settings.js";
import { consumeAuthToken, issueAuthToken } from "../lib/tokens.js";
import { toSessionUser } from "../lib/users.js";
import { requireAuth, requireAuthAllowSuspended, signToken, type AuthedRequest } from "../middleware/auth.js";
import { ACCOUNT_DELETE_CONFIRMATION, deleteUserAccount } from "../lib/accountDeletion.js";
import { oauthRouter } from "./oauth.js";

export const authRouter = Router();
authRouter.use(oauthRouter);

const signupSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
  name: z.string().min(2),
  country: z.string().length(2).refine((code) => isSupportedCountry(code), "Unknown country").optional(),
  city: z.string().optional(),
  postalCode: z.string().optional(),
  zip: z.string().optional(),
  agreedToTerms: z.boolean().optional(),
});

async function sendVerificationEmail(user: { id: string; email: string; name: string }) {
  const token = await issueAuthToken(user.id, "email_verify", 24);
  const link = `${env.appUrl}/verify-email?token=${token}`;
  await sendEmail({
    to: user.email,
    subject: "Verify your Bunny email",
    text: `Hi ${user.name},\n\nConfirm your Bunny email by opening this link:\n${link}\n\nThis link expires in 24 hours.`,
  });
  return token;
}

authRouter.post(
  "/signup",
  signupRateLimit,
  asyncHandler(async (req, res) => {
    const body = signupSchema.parse(req.body);
    assertNoContactInfo(body.name);
    if (body.agreedToTerms !== true) {
      throw new HttpError(400, "Please agree to the Terms of Service and Privacy Policy");
    }
    if (!(await getAllowNewSignups())) {
      throw new HttpError(403, "New signups are currently closed", "SIGNUPS_CLOSED");
    }
    const countryCode = (body.country || "US").toUpperCase();
    const countrySetting = await prisma.appSetting.findUnique({ where: { key: `country.${countryCode}` } });
    if (countrySetting?.value === "false") {
      throw new HttpError(403, "Bunny is not available in that country yet", "COUNTRY_DISABLED");
    }
    const existing = await prisma.user.findUnique({ where: { email: body.email.toLowerCase() } });
    if (existing) throw new HttpError(409, "An account with that email already exists");
    const { assertNotBlocked, clientIp, recordSignupRisk, emitOwnerAlert } = await import("../lib/risk.js");
    const ip = clientIp(req);
    const userAgent = String(req.headers["user-agent"] || "");
    await assertNotBlocked({ ip, email: body.email.toLowerCase(), userAgent });
    const autoVerify = shouldAutoVerifyEmail();
    const user = await prisma.user.create({
      data: {
        email: body.email.toLowerCase(),
        passwordHash: await bcrypt.hash(body.password, 10),
        name: body.name.trim(),
        country: (body.country || "US").toUpperCase(),
        city: body.city?.trim() || "",
        postalCode: (body.postalCode || body.zip || "").trim(),
        currency: currencyForCountry(body.country || "US"),
        emailVerified: autoVerify,
        emailVerifiedAt: autoVerify ? new Date() : null,
        signupIp: ip,
        signupUserAgent: userAgent.slice(0, 240),
      },
    });
    await recordSignupRisk(user.id, ip, userAgent, user.email);
    const openRisk = await prisma.riskSignal.count({ where: { userId: user.id, status: "open" } });
    if (openRisk) await emitOwnerAlert("high_risk_signup", "High-risk signup", user.email);
    try {
      await sendVerificationEmail(user);
    } catch (error) {
      console.error("Verification email failed after signup", error);
    }
    res.status(201).json({ token: signToken(user.id, user.tokenVersion), user: await toSessionUser(user) });
  }),
);

authRouter.post(
  "/signin",
  authRateLimit,
  asyncHandler(async (req, res) => {
    const body = z.object({ email: z.string().email(), password: z.string().min(1), totpCode: z.string().optional() }).parse(req.body);
    const user = await prisma.user.findUnique({ where: { email: body.email.toLowerCase() } });
    if (!user || !(await bcrypt.compare(body.password, user.passwordHash))) {
      throw new HttpError(401, "Email or password is incorrect");
    }
    if (user.email.endsWith("@deleted.bunny.invalid")) {
      throw new HttpError(401, "Email or password is incorrect");
    }
    const { refreshAccountRestriction, accountRestriction } = await import("../lib/enforcement.js");
    const current = await refreshAccountRestriction(user);
    const restriction = accountRestriction(current);
    if (restriction.blocked) {
      throw new HttpError(403, restriction.message, restriction.code);
    }
    if (current.isAdmin && current.totpEnabled) {
      const { verifyTotp } = await import("../lib/totp.js");
      if (!body.totpCode || !verifyTotp(current.totpSecret, body.totpCode)) {
        throw new HttpError(401, "Enter the 6-digit authenticator code", "TOTP_REQUIRED");
      }
    }
    const { clientIp } = await import("../lib/risk.js");
    const { recordAdminSession } = await import("../lib/operator.js");
    await recordAdminSession(current, clientIp(req), String(req.headers["user-agent"] || ""));
    res.json({ token: signToken(current.id, current.tokenVersion), user: await toSessionUser(current) });
  }),
);

authRouter.get(
  "/me",
  requireAuth,
  asyncHandler(async (req, res) => {
    res.json({ user: await toSessionUser((req as AuthedRequest).user) });
  }),
);

authRouter.post(
  "/verify-email",
  asyncHandler(async (req, res) => {
    const body = z.object({ token: z.string().min(10) }).parse(req.body);
    const user = await consumeAuthToken(body.token, "email_verify");
    const updated = await prisma.user.update({
      where: { id: user.id },
      data: { emailVerified: true, emailVerifiedAt: new Date() },
    });
    res.json({ user: await toSessionUser(updated) });
  }),
);

authRouter.get(
  "/verify-email",
  asyncHandler(async (req, res) => {
    const token = typeof req.query.token === "string" ? req.query.token : "";
    const user = await consumeAuthToken(token, "email_verify");
    const updated = await prisma.user.update({
      where: { id: user.id },
      data: { emailVerified: true, emailVerifiedAt: new Date() },
    });
    res.json({ user: await toSessionUser(updated) });
  }),
);

authRouter.post(
  "/resend-verification",
  requireAuth,
  passwordResetRateLimit,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    if (user.emailVerified) {
      res.json({ ok: true, alreadyVerified: true });
      return;
    }
    try {
      await sendVerificationEmail(user);
    } catch (error) {
      console.error("Verification email failed", error);
      throw new HttpError(503, "Could not send the verification email. Try again in a moment.");
    }
    res.json({ ok: true });
  }),
);

authRouter.post(
  "/forgot-password",
  passwordResetRateLimit,
  asyncHandler(async (req, res) => {
    const body = z.object({ email: z.string().email() }).parse(req.body);
    const user = await prisma.user.findUnique({ where: { email: body.email.toLowerCase() } });
    if (user) {
      try {
        const token = await issueAuthToken(user.id, "password_reset", 1);
        const link = `${env.appUrl}/reset-password?token=${token}`;
        await sendEmail({
          to: user.email,
          subject: "Reset your Bunny password",
          text: `Hi ${user.name},\n\nReset your Bunny password with this link:\n${link}\n\nThis link expires in 1 hour and can be used once.`,
        });
      } catch (error) {
        console.error("Password reset email failed", error);
        throw new HttpError(503, "Could not send the password reset email. Try again in a moment.");
      }
    }
    res.json({ ok: true, message: "If that email is registered, a reset link is on its way." });
  }),
);

authRouter.post(
  "/reset-password",
  passwordResetRateLimit,
  asyncHandler(async (req, res) => {
    const body = z
      .object({
        token: z.string().min(10),
        password: z.string().min(6),
      })
      .parse(req.body);
    const user = await consumeAuthToken(body.token, "password_reset");
    await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash: await bcrypt.hash(body.password, 10) },
    });
    res.json({ ok: true });
  }),
);

function isAccountDeleteConfirmed(body: unknown) {
  if (body == null) return true;
  if (typeof body !== "object" || Array.isArray(body)) return false;
  const record = body as Record<string, unknown>;
  if (Object.keys(record).length === 0) return true;
  if (record.confirmed === true) return true;
  if (record.confirmation === ACCOUNT_DELETE_CONFIRMATION) return true;
  return false;
}

async function handleAccountDelete(req: AuthedRequest, res: { json: (body: unknown) => void }) {
  if (!isAccountDeleteConfirmed(req.body)) {
    throw new HttpError(400, "Confirm account deletion to continue", "DELETE_CONFIRMATION_REQUIRED");
  }
  const result = await deleteUserAccount(req.user);
  res.json({ ok: true, deleted: true, mode: result.mode });
}

authRouter.delete(
  "/account",
  requireAuthAllowSuspended,
  authRateLimit,
  asyncHandler(async (req, res) => {
    await handleAccountDelete(req as AuthedRequest, res);
  }),
);

authRouter.post(
  "/delete-account",
  requireAuthAllowSuspended,
  authRateLimit,
  asyncHandler(async (req, res) => {
    await handleAccountDelete(req as AuthedRequest, res);
  }),
);

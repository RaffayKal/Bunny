import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db.js";
import { checkrEnabled, env } from "../env.js";
import { startBackgroundCheck, syncBackgroundCheck } from "../lib/checkr.js";
import { asyncHandler, HttpError } from "../lib/http.js";
import { getStripe } from "../lib/stripe.js";
import { toSessionUser } from "../lib/users.js";
import {
  applyStripeIdentityVerified,
  getUserVerificationStatus,
  submitSelfieForReview,
} from "../lib/verificationReview.js";
import { requireAuth, type AuthedRequest } from "../middleware/auth.js";

export const verificationRouter = Router();

const STRIPE_IDENTITY_UNAVAILABLE =
  "Stripe Identity isn't enabled yet. You can use Quick Selfie Verification instead.";
const SELFIE_DATA_URL = /^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=\s]+)$/i;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_SELFIE_BYTES = 5 * 1024 * 1024;

function stripeIdentityUnavailable() {
  return new HttpError(400, STRIPE_IDENTITY_UNAVAILABLE, "STRIPE_IDENTITY_UNAVAILABLE");
}

function isLocalVerificationMarker(sessionId: string | null | undefined) {
  return Boolean(sessionId && (sessionId.startsWith("sim_") || sessionId.startsWith("selfie_verified_")));
}

function phoneDigitCount(value: string) {
  return (value.match(/\d/g) || []).length;
}

function looksLikeImage(buffer: Buffer, mime: string) {
  if (buffer.length < 12) return false;
  if (mime === "image/jpeg" || mime === "image/jpg") {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mime === "image/png") {
    return buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
  }
  if (mime === "image/webp") {
    return buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP";
  }
  return false;
}

function parseSelfieDataUrl(selfieDataUrl: string) {
  const trimmed = selfieDataUrl.trim();
  if (!trimmed) {
    throw new HttpError(400, "A live selfie photo is required");
  }
  const match = SELFIE_DATA_URL.exec(trimmed);
  if (!match) {
    throw new HttpError(400, "Selfie must be a JPEG, PNG, or WebP image");
  }
  const mime = match[1].toLowerCase() === "jpg" ? "jpeg" : match[1].toLowerCase();
  const buffer = Buffer.from(match[2].replace(/\s/g, ""), "base64");
  if (!buffer.length) {
    throw new HttpError(400, "Selfie photo is empty");
  }
  if (buffer.length > MAX_SELFIE_BYTES) {
    throw new HttpError(400, "Selfie photo must be under 5 MB");
  }
  if (!looksLikeImage(buffer, `image/${mime}`)) {
    throw new HttpError(400, "Selfie must be a JPEG, PNG, or WebP image");
  }
  return { buffer, mimeType: `image/${mime}` };
}

verificationRouter.get(
  "/status",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    const current = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    res.json(await getUserVerificationStatus(current));
  }),
);

verificationRouter.post(
  "/stripe-identity",
  requireAuth,
  asyncHandler(async (req, res) => {
    if (process.env.STRIPE_IDENTITY_ENABLED !== "true") {
      throw stripeIdentityUnavailable();
    }
    const user = (req as AuthedRequest).user;
    const stripe = getStripe();
    if (!stripe) {
      throw stripeIdentityUnavailable();
    }
    try {
      const session = await stripe.identity.verificationSessions.create({
        type: "document",
        metadata: { userId: user.id },
        return_url: `${env.appUrl}/profile?identity=done`,
      });
      await prisma.user.update({
        where: { id: user.id },
        data: { stripeIdentitySessionId: session.id },
      });
      res.json({
        simulated: false,
        sessionId: session.id,
        url: session.url,
        clientSecret: session.client_secret,
      });
    } catch (err) {
      if (err instanceof HttpError) throw err;
      throw stripeIdentityUnavailable();
    }
  }),
);

verificationRouter.post(
  "/stripe-identity/sync",
  requireAuth,
  asyncHandler(async (req, res) => {
    if (process.env.STRIPE_IDENTITY_ENABLED !== "true") {
      throw stripeIdentityUnavailable();
    }
    const user = (req as AuthedRequest).user;
    const stripe = getStripe();
    if (!stripe || !user.stripeIdentitySessionId || isLocalVerificationMarker(user.stripeIdentitySessionId)) {
      const current = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
      res.json({ user: await toSessionUser(current), verified: current.verifiedBadge });
      return;
    }
    try {
      const session = await stripe.identity.verificationSessions.retrieve(user.stripeIdentitySessionId);
      if (session.status !== "verified") {
        throw new HttpError(400, "Stripe Identity verification is not complete yet");
      }
      const updated = await applyStripeIdentityVerified({
        userId: user.id,
        sessionId: user.stripeIdentitySessionId,
      });
      const current = updated || (await prisma.user.findUniqueOrThrow({ where: { id: user.id } }));
      res.json({ user: await toSessionUser(current), verified: current.verifiedBadge });
    } catch (err) {
      if (err instanceof HttpError) throw err;
      throw stripeIdentityUnavailable();
    }
  }),
);

verificationRouter.post(
  "/selfie",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    const body = z
      .object({
        contactMethod: z.enum(["email", "phone"]),
        contactValue: z.string(),
        selfieDataUrl: z.string(),
      })
      .parse(req.body);

    const contactValue = body.contactValue.trim();
    if (body.contactMethod === "email") {
      if (!EMAIL_PATTERN.test(contactValue)) {
        throw new HttpError(400, "Enter a valid email address");
      }
    } else if (phoneDigitCount(contactValue) < 7) {
      throw new HttpError(400, "Enter a valid phone number with at least 7 digits");
    }

    const selfie = parseSelfieDataUrl(body.selfieDataUrl);
    const submission = await submitSelfieForReview({
      user,
      mimeType: selfie.mimeType,
      buffer: selfie.buffer,
    });
    const current = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    res.json({
      verified: false,
      status: "pending",
      submissionId: submission.id,
      message: "Your verification photo was submitted and is pending admin review.",
      method: "selfie",
      user: await toSessionUser(current),
    });
  }),
);

verificationRouter.post(
  "/background-check",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    if (!user.offerServices) {
      throw new HttpError(403, "Background checks are available to workers only");
    }
    const result = await startBackgroundCheck(user);
    if ("invitationUrl" in result) {
      res.json({
        simulated: false,
        status: result.user.backgroundCheckStatus,
        invitationUrl: result.invitationUrl,
        user: await toSessionUser(result.user),
      });
      return;
    }
    res.json({
      simulated: true,
      status: result.backgroundCheckStatus,
      backgroundChecked: result.backgroundCheckedBadge,
      user: await toSessionUser(result),
    });
  }),
);

verificationRouter.post(
  "/background-check/sync",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    if (!user.offerServices) {
      throw new HttpError(403, "Background checks are available to workers only");
    }
    const updated = await syncBackgroundCheck(user);
    res.json({
      simulated: !checkrEnabled(),
      status: updated.backgroundCheckStatus,
      backgroundChecked: updated.backgroundCheckedBadge,
      user: await toSessionUser(updated),
    });
  }),
);

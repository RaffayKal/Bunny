import { Router } from "express";
import { prisma } from "../db.js";
import { checkrEnabled, env, stripeEnabled } from "../env.js";
import { startBackgroundCheck, syncBackgroundCheck } from "../lib/checkr.js";
import { asyncHandler, HttpError } from "../lib/http.js";
import { getStripe } from "../lib/stripe.js";
import { toSessionUser } from "../lib/users.js";
import { requireAuth, type AuthedRequest } from "../middleware/auth.js";

export const verificationRouter = Router();

verificationRouter.post(
  "/stripe-identity",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    const stripe = getStripe();
    if (stripe && stripeEnabled()) {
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
      return;
    }

    const updated = await prisma.user.update({
      where: { id: user.id },
      data: {
        verifiedBadge: true,
        stripeIdentitySessionId: `sim_${user.id}`,
      },
    });
    res.json({
      simulated: true,
      verified: true,
      user: await toSessionUser(updated),
    });
  }),
);

verificationRouter.post(
  "/stripe-identity/sync",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    const stripe = getStripe();
    if (!stripe || !user.stripeIdentitySessionId || user.stripeIdentitySessionId.startsWith("sim_")) {
      const current = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
      res.json({ user: await toSessionUser(current), verified: current.verifiedBadge });
      return;
    }
    const session = await stripe.identity.verificationSessions.retrieve(user.stripeIdentitySessionId);
    if (session.status !== "verified") {
      throw new HttpError(400, "Stripe Identity verification is not complete yet");
    }
    const updated = await prisma.user.update({
      where: { id: user.id },
      data: { verifiedBadge: true },
    });
    res.json({ user: await toSessionUser(updated), verified: true });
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

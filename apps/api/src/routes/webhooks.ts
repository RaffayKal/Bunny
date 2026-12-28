import { Router } from "express";
import type { Request, Response } from "express";
import { prisma } from "../db.js";
import { env, isProduction } from "../env.js";
import { applyCheckrReport, assertCheckrWebhookAuth } from "../lib/checkr.js";
import { applyStoreBillingEvent, assertStoreBillingWebhookAuth, parseStoreBillingEvent, parseWebhookBody } from "../lib/storeBilling.js";
import { getStripe } from "../lib/stripe.js";

export const webhooksRouter = Router();

function parseUnsignedStripeEvent(body: unknown) {
  if (Buffer.isBuffer(body)) return JSON.parse(body.toString("utf8"));
  if (typeof body === "string") return JSON.parse(body);
  return body;
}

webhooksRouter.post("/stripe", async (req: Request, res: Response) => {
  const stripe = getStripe();
  if (!stripe) return res.status(400).json({ error: "Stripe is not configured" });

  let event = req.body;
  if (env.stripeWebhookSecret) {
    const signature = req.headers["stripe-signature"];
    if (!signature || typeof signature !== "string") {
      return res.status(400).json({ error: "Missing Stripe signature" });
    }
    try {
      event = stripe.webhooks.constructEvent(req.body, signature, env.stripeWebhookSecret);
    } catch {
      return res.status(400).json({ error: "Invalid Stripe signature" });
    }
  } else if (isProduction()) {
    return res.status(400).json({ error: "Stripe webhook secret is not configured" });
  } else {
    try {
      event = parseUnsignedStripeEvent(req.body);
    } catch {
      return res.status(400).json({ error: "Invalid Stripe webhook payload" });
    }
  }

  try {
    if (event.id) {
      try {
        await prisma.stripeWebhookEvent.create({
          data: { id: event.id, type: event.type || "unknown", payload: JSON.stringify(event) },
        });
      } catch {
        return res.json({ received: true, duplicate: true });
      }
    }

    const { applyStripeWebhookEvent } = await import("../lib/stripeWebhookApply.js");
    try {
      await applyStripeWebhookEvent(event);
    } catch (error) {
      if (error instanceof Error && "status" in error && Number((error as { status: number }).status) === 400 && event.type === "checkout.session.completed") {
        if (event.id) await prisma.stripeWebhookEvent.delete({ where: { id: event.id } }).catch(() => undefined);
        return res.status(400).json({ error: error.message });
      }
      if (!(error instanceof Error && "status" in error && Number((error as { status: number }).status) === 400)) {
        throw error;
      }
    }

    res.json({ received: true });
  } catch (error) {
    if (event?.id) {
      await prisma.stripeWebhookEvent.delete({ where: { id: event.id } }).catch(() => undefined);
    }
    console.error(error);
    res.status(500).json({ error: "Webhook handler failed" });
  }
});

webhooksRouter.post("/store-billing", async (req: Request, res: Response) => {
  try {
    assertStoreBillingWebhookAuth(
      (typeof req.headers.authorization === "string" && req.headers.authorization) ||
        (typeof req.headers["x-store-billing-secret"] === "string" ? req.headers["x-store-billing-secret"] : undefined),
    );
    const payload = parseWebhookBody(req.body) as Record<string, unknown>;
    const event = parseStoreBillingEvent(payload);
    const user = await applyStoreBillingEvent(event);
    res.json({ received: true, userId: user.id, membershipStatus: user.membershipStatus });
  } catch (error) {
    const status = error instanceof Error && "status" in error ? Number((error as { status: number }).status) : 400;
    res.status(status || 400).json({ error: error instanceof Error ? error.message : "Store billing webhook failed" });
  }
});

webhooksRouter.post("/checkr", async (req: Request, res: Response) => {
  try {
    assertCheckrWebhookAuth(
      (typeof req.headers.authorization === "string" && req.headers.authorization) ||
        (typeof req.headers["x-checkr-signature"] === "string" ? req.headers["x-checkr-signature"] : undefined),
    );
    const payload = parseWebhookBody(req.body) as {
      type?: string;
      data?: { object?: { id?: string; status?: string; result?: string | null; candidate_id?: string; custom_id?: string } };
      candidate_id?: string;
      custom_id?: string;
      id?: string;
      status?: string;
      result?: string | null;
    };
    const report = payload.data?.object || payload;
    const candidateId = report.candidate_id || payload.candidate_id;
    const customId = report.custom_id || payload.custom_id;
    const user =
      (customId ? await prisma.user.findUnique({ where: { id: customId } }) : null) ||
      (candidateId ? await prisma.user.findFirst({ where: { checkrCandidateId: candidateId } }) : null);
    if (user && report.id) {
      await applyCheckrReport(user.id, {
        id: report.id,
        status: report.status,
        result: report.result,
        candidate_id: candidateId,
      });
    }
    res.json({ received: true });
  } catch (error) {
    const status = error instanceof Error && "status" in error ? Number((error as { status: number }).status) : 400;
    res.status(status || 400).json({ error: error instanceof Error ? error.message : "Checkr webhook failed" });
  }
});

import { Router } from "express";
import type { Request, Response } from "express";
import { prisma } from "../db.js";
import { env, isProduction } from "../env.js";
import { applyCheckrReport, assertCheckrWebhookAuth } from "../lib/checkr.js";
import { activatePaidMembership, checkoutSessionIsPaid, membershipExpiry, subscriptionPeriodEnd } from "../lib/membership.js";
import { applyStoreBillingEvent, assertStoreBillingWebhookAuth, parseStoreBillingEvent, parseWebhookBody } from "../lib/storeBilling.js";
import { getStripe } from "../lib/stripe.js";

export const webhooksRouter = Router();

function subscriptionIdFromInvoice(invoice: {
  subscription?: string | { id?: string } | null;
  parent?: { subscription_details?: { subscription?: string | { id?: string } | null } };
}) {
  const direct = invoice.subscription;
  if (typeof direct === "string") return direct;
  if (direct && typeof direct === "object" && direct.id) return direct.id;
  const nested = invoice.parent?.subscription_details?.subscription;
  if (typeof nested === "string") return nested;
  if (nested && typeof nested === "object" && nested.id) return nested.id;
  return null;
}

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
      const seen = await prisma.stripeWebhookEvent.findUnique({ where: { id: event.id } });
      if (seen) return res.json({ received: true, duplicate: true });
    }

    if (event.type === "checkout.session.completed") {
      const session = event.data.object;
      const userId = session.metadata?.userId;
      if (userId && session.mode === "subscription") {
        if (!checkoutSessionIsPaid(session)) {
          return res.status(400).json({ error: "Checkout session is not paid" });
        }
        const subscriptionId = typeof session.subscription === "string" ? session.subscription : session.subscription?.id;
        const subscription = subscriptionId ? await stripe.subscriptions.retrieve(subscriptionId) : null;
        await activatePaidMembership({
          userId,
          source: "stripe",
          expiresAt: subscriptionPeriodEnd(subscription) || membershipExpiry(),
          stripeCustomerId: typeof session.customer === "string" ? session.customer : session.customer?.id,
          stripeSubscriptionId: subscriptionId,
          methodLabel: "Stripe Checkout",
          stripeSessionId: session.id,
        });
      }
      if (userId && session.mode === "setup" && session.setup_intent) {
        const setupIntentId =
          typeof session.setup_intent === "string" ? session.setup_intent : session.setup_intent.id;
        const setupIntent = await stripe.setupIntents.retrieve(setupIntentId);
        const paymentMethodId =
          typeof setupIntent.payment_method === "string"
            ? setupIntent.payment_method
            : setupIntent.payment_method?.id;
        if (paymentMethodId) {
          const existing = await prisma.savedPaymentMethod.findFirst({
            where: { userId, stripePaymentMethodId: paymentMethodId },
          });
          await prisma.savedPaymentMethod.updateMany({
            where: { userId },
            data: { isDefault: false },
          });
          if (existing) {
            await prisma.savedPaymentMethod.update({
              where: { id: existing.id },
              data: { isDefault: true },
            });
          } else {
            const pm = await stripe.paymentMethods.retrieve(paymentMethodId);
            const bank = pm.us_bank_account;
            await prisma.savedPaymentMethod.create({
              data: {
                userId,
                type:
                  pm.type === "cashapp"
                    ? "cashapp"
                    : pm.type === "card"
                      ? "card"
                      : "bank_account",
                brand:
                  bank?.bank_name ||
                  pm.card?.brand ||
                  (pm.type === "cashapp" ? "Cash App Pay" : pm.type),
                last4: bank?.last4 || pm.card?.last4 || pm.sepa_debit?.last4 || pm.bacs_debit?.last4 || pm.acss_debit?.last4 || "APP",
                bankName: bank?.bank_name || pm.bacs_debit?.sort_code || "",
                accountType: bank?.account_type || "",
                country: pm.billing_details?.address?.country || "",
                rail:
                  pm.type === "us_bank_account"
                    ? "ach"
                    : pm.type === "bacs_debit"
                      ? "sort_code"
                      : pm.type === "sepa_debit"
                        ? "sepa"
                        : pm.type === "acss_debit"
                          ? "eft"
                          : "",
                isDemo: false,
                isDefault: true,
                stripePaymentMethodId: pm.id,
              },
            });
          }
        }
      }
    }

    if (event.type === "invoice.paid") {
      const invoice = event.data.object;
      const subscriptionId = subscriptionIdFromInvoice(invoice);
      const customerId = typeof invoice.customer === "string" ? invoice.customer : invoice.customer?.id;
      const user =
        (typeof subscriptionId === "string"
          ? await prisma.user.findFirst({ where: { stripeSubscriptionId: subscriptionId } })
          : null) ||
        (customerId ? await prisma.user.findFirst({ where: { stripeCustomerId: customerId } }) : null);
      if (user) {
        const subscription =
          typeof subscriptionId === "string" ? await stripe.subscriptions.retrieve(subscriptionId) : null;
        await activatePaidMembership({
          userId: user.id,
          source: "stripe",
          expiresAt: subscriptionPeriodEnd(subscription) || membershipExpiry(),
          stripeCustomerId: customerId,
          stripeSubscriptionId: typeof subscriptionId === "string" ? subscriptionId : user.stripeSubscriptionId,
          methodLabel: "Stripe subscription",
          stripeInvoiceId: typeof invoice.id === "string" ? invoice.id : null,
        });
      }
    }

    if (event.type === "customer.subscription.updated") {
      const subscription = event.data.object;
      const subscriptionId = subscription.id;
      const customerId = typeof subscription.customer === "string" ? subscription.customer : subscription.customer?.id;
      const user =
        (typeof subscriptionId === "string"
          ? await prisma.user.findFirst({ where: { stripeSubscriptionId: subscriptionId } })
          : null) ||
        (customerId ? await prisma.user.findFirst({ where: { stripeCustomerId: customerId } }) : null);
      if (user) {
        const live = typeof subscriptionId === "string" ? await stripe.subscriptions.retrieve(subscriptionId) : subscription;
        await activatePaidMembership({
          userId: user.id,
          source: "stripe",
          expiresAt: subscriptionPeriodEnd(live) || membershipExpiry(),
          stripeCustomerId: customerId,
          stripeSubscriptionId: typeof subscriptionId === "string" ? subscriptionId : user.stripeSubscriptionId,
          methodLabel: "Stripe subscription",
          recordPayment: false,
        });
      }
    }

    if (event.type === "customer.subscription.deleted") {
      const subscription = event.data.object;
      await prisma.user.updateMany({
        where: { stripeSubscriptionId: subscription.id },
        data: { membershipStatus: "canceled", stripeSubscriptionId: null },
      });
    }

    if (event.id) {
      await prisma.stripeWebhookEvent.upsert({
        where: { id: event.id },
        update: {},
        create: { id: event.id, type: event.type || "unknown" },
      });
    }

    res.json({ received: true });
  } catch (error) {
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

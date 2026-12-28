import { prisma } from "../db.js";
import { HttpError } from "./http.js";
import { activatePaidMembership, checkoutSessionIsPaid, membershipExpiry, subscriptionPeriodEnd } from "./membership.js";
import { saveStripePaymentMethod } from "./methods.js";
import { getStripe } from "./stripe.js";
import { applyStripeIdentityVerified } from "./verificationReview.js";
import { releaseHeldPaymentsForWorker } from "./payments.js";
import { releaseHeldMarketplacePaymentsForSeller } from "./marketplacePayments.js";

const SUPPORTED = new Set([
  "checkout.session.completed",
  "invoice.paid",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "account.updated",
  "identity.verification_session.verified",
]);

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

export async function applyStripeWebhookEvent(event: { type?: string; data?: { object?: Record<string, unknown> } }) {
  const type = event.type || "";
  if (!SUPPORTED.has(type)) {
    throw new HttpError(400, `Webhook type ${type || "unknown"} cannot be replayed`);
  }
  const stripe = getStripe();
  const object = (event.data?.object || {}) as Record<string, any>;

  if (type === "checkout.session.completed") {
    const session = object;
    const userId = session.metadata?.userId;
    if (userId && session.mode === "subscription") {
      if (!checkoutSessionIsPaid(session)) {
        throw new HttpError(400, "Checkout session is not paid");
      }
      const subscriptionId = typeof session.subscription === "string" ? session.subscription : session.subscription?.id;
      const subscription = stripe && subscriptionId ? await stripe.subscriptions.retrieve(subscriptionId) : null;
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
    if (userId && session.mode === "setup" && session.setup_intent && stripe) {
      const setupIntentId = typeof session.setup_intent === "string" ? session.setup_intent : session.setup_intent.id;
      const setupIntent = await stripe.setupIntents.retrieve(setupIntentId);
      const paymentMethodId =
        typeof setupIntent.payment_method === "string" ? setupIntent.payment_method : setupIntent.payment_method?.id;
      if (paymentMethodId) {
        const pm = await stripe.paymentMethods.retrieve(paymentMethodId);
        const customerId = typeof session.customer === "string" ? session.customer : session.customer?.id;
        if (customerId && pm.customer !== customerId) {
          try {
            await stripe.paymentMethods.attach(paymentMethodId, { customer: customerId });
          } catch {
            // Checkout setup usually attaches the method already; saving still proceeds.
          }
        }
        await saveStripePaymentMethod(userId, pm, { makeDefault: true });
      }
    }
    return { applied: true, type };
  }

  if (type === "invoice.paid") {
    const invoice = object;
    const subscriptionId = subscriptionIdFromInvoice(invoice);
    const customerId = typeof invoice.customer === "string" ? invoice.customer : invoice.customer?.id;
    const user =
      (typeof subscriptionId === "string" ? await prisma.user.findFirst({ where: { stripeSubscriptionId: subscriptionId } }) : null) ||
      (customerId ? await prisma.user.findFirst({ where: { stripeCustomerId: customerId } }) : null);
    if (user) {
      const subscription = stripe && typeof subscriptionId === "string" ? await stripe.subscriptions.retrieve(subscriptionId) : null;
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
    return { applied: true, type };
  }

  if (type === "customer.subscription.updated") {
    const subscription = object;
    const subscriptionId = subscription.id;
    const customerId = typeof subscription.customer === "string" ? subscription.customer : subscription.customer?.id;
    const user =
      (typeof subscriptionId === "string" ? await prisma.user.findFirst({ where: { stripeSubscriptionId: subscriptionId } }) : null) ||
      (customerId ? await prisma.user.findFirst({ where: { stripeCustomerId: customerId } }) : null);
    if (user) {
      const live = stripe && typeof subscriptionId === "string" ? await stripe.subscriptions.retrieve(subscriptionId) : subscription;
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
    return { applied: true, type };
  }

  if (type === "customer.subscription.deleted") {
    await prisma.user.updateMany({
      where: { stripeSubscriptionId: object.id },
      data: { membershipStatus: "canceled", stripeSubscriptionId: null },
    });
    return { applied: true, type };
  }

  if (type === "account.updated") {
    if (object.id) {
      const user = await prisma.user.findFirst({ where: { stripeConnectAccountId: object.id } });
      if (user) {
        const active = Boolean(object.payouts_enabled || object.charges_enabled);
        await prisma.user.update({
          where: { id: user.id },
          data: { payoutAccountStatus: active ? "active" : "pending" },
        });
        if (active && !user.payoutHold) {
          await releaseHeldPaymentsForWorker(user.id);
          await releaseHeldMarketplacePaymentsForSeller(user.id);
        }
      }
    }
    return { applied: true, type };
  }

  if (!object.status || object.status === "verified") {
    await applyStripeIdentityVerified({
      userId: object.metadata?.userId,
      sessionId: object.id,
    });
  }
  return { applied: true, type };
}

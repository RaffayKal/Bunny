import { Router } from "express";
import { z } from "zod";
import { bankRailForCountry, formatMembershipPrice } from "@bunny/shared";
import { prisma } from "../db.js";
import { env, storeBillingEnabled, stripeEnabled } from "../env.js";
import { asyncHandler, HttpError } from "../lib/http.js";
import { demoBankToken } from "../lib/ids.js";
import { activatePaidMembership, checkoutSessionIsPaid, membershipExpiry, serializeMembershipReceipt, subscriptionPeriodEnd } from "../lib/membership.js";
import { getMembershipPriceCents, getMembershipPriceMajor } from "../lib/settings.js";
import { syncRevenueCatSubscriber } from "../lib/storeBilling.js";
import { getStripe } from "../lib/stripe.js";
import { isMembershipActive, toSessionUser } from "../lib/users.js";
import { requireAuth, type AuthedRequest } from "../middleware/auth.js";

export const membershipRouter = Router();

async function membershipPayload(user: AuthedRequest["user"]) {
  const receipts = await prisma.membershipPayment.findMany({
    where: { userId: user.id, status: "approved" },
    orderBy: { createdAt: "desc" },
    take: 10,
  });
  return {
    status: user.membershipStatus,
    active: isMembershipActive(user),
    expiresAt: user.membershipExpiresAt?.toISOString() ?? null,
    source: user.membershipSource,
    priceLabel: formatMembershipPrice(await getMembershipPriceCents()),
    currency: "USD",
    priceAmount: await getMembershipPriceMajor(),
    stripeEnabled: stripeEnabled(),
    demoEnabled: !stripeEnabled(),
    storeBillingEnabled: storeBillingEnabled(),
    storeBillingProvider: storeBillingEnabled() ? "revenuecat" : "fallback",
    webCheckoutFallback: true,
    receipts: receipts.map(serializeMembershipReceipt),
  };
}

function periodEndFromSubscription(
  subscription: { current_period_end?: number; items?: { data?: Array<{ current_period_end?: number }> } } | null,
) {
  return subscriptionPeriodEnd(subscription) || membershipExpiry();
}

membershipRouter.get(
  "/",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    res.json({ membership: await membershipPayload(user) });
  }),
);

membershipRouter.post(
  "/pay",
  requireAuth,
  asyncHandler(async (req, res) => {
    if (stripeEnabled()) {
      throw new HttpError(400, `Use Pay ${formatMembershipPrice(await getMembershipPriceCents())} in-app with Stripe Checkout`);
    }
    const user = (req as AuthedRequest).user;
    if (isMembershipActive(user)) throw new HttpError(400, "Your membership is already active");
    const body = z
      .object({
        paymentMethodId: z.string().optional(),
        type: z.enum(["card", "cashapp", "bank_account"]).optional(),
        bankName: z.string().min(2).max(80).optional(),
        last4: z.string().regex(/^\d{4}$/).optional(),
      })
      .parse(req.body ?? {});

    let method = body.paymentMethodId
      ? await prisma.savedPaymentMethod.findFirst({ where: { id: body.paymentMethodId, userId: user.id } })
      : await prisma.savedPaymentMethod.findFirst({
          where: { userId: user.id },
          orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
        });

    if (!method) {
      const type = body.type || "card";
      await prisma.savedPaymentMethod.updateMany({ where: { userId: user.id }, data: { isDefault: false } });
      method = await prisma.savedPaymentMethod.create({
        data: {
          userId: user.id,
          type,
          brand: type === "cashapp" ? "Cash App Pay" : type === "bank_account" ? body.bankName || "Demo Bank" : "Demo Visa",
          bankName: type === "bank_account" ? body.bankName || "Demo Bank" : "",
          accountType: type === "bank_account" ? "checking" : "",
          last4: type === "cashapp" ? "APP" : body.last4 || "4242",
          country: user.country,
          rail: type === "bank_account" ? bankRailForCountry(user.country) : "",
          isDemo: true,
          isDefault: true,
          stripePaymentMethodId: type === "bank_account" ? demoBankToken() : undefined,
        },
      });
    }

    const methodLabel =
      method.type === "cashapp"
        ? "Cash App Pay"
        : method.type === "bank_account" || method.type === "us_bank_account"
          ? `${method.bankName || method.brand} •••• ${method.last4}`
          : `${method.brand || "Card"} •••• ${method.last4}`;

    const activated = await activatePaidMembership({
      userId: user.id,
      source: "in_app",
      methodLabel,
      note: `In-app membership payment via ${methodLabel}`,
    });

    if (!activated.payment) throw new HttpError(500, "Membership receipt was not recorded");
    res.json({
      user: await toSessionUser(activated.user),
      receipt: serializeMembershipReceipt(activated.payment),
      membership: await membershipPayload(activated.user),
    });
  }),
);

membershipRouter.post(
  "/demo/activate",
  requireAuth,
  asyncHandler(async (req, res) => {
    if (stripeEnabled() && !env.demoMembership) {
      throw new HttpError(403, "Demo membership is disabled");
    }
    if (stripeEnabled()) {
      throw new HttpError(400, `Use Pay ${formatMembershipPrice(await getMembershipPriceCents())} in-app with Stripe Checkout`);
    }
    const activated = await activatePaidMembership({
      userId: (req as AuthedRequest).user.id,
      source: "in_app",
      methodLabel: "In-app checkout",
    });
    if (!activated.payment) throw new HttpError(500, "Membership receipt was not recorded");
    res.json({ user: await toSessionUser(activated.user), receipt: serializeMembershipReceipt(activated.payment) });
  }),
);

membershipRouter.post(
  "/store-billing/sync",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    const synced = await syncRevenueCatSubscriber(user.storeBillingAppUserId || user.id);
    const current = synced || (await prisma.user.findUniqueOrThrow({ where: { id: user.id } }));
    res.json({
      user: await toSessionUser(current),
      membership: await membershipPayload(current),
      storeBillingEnabled: storeBillingEnabled(),
      fallback: !storeBillingEnabled(),
    });
  }),
);

membershipRouter.post(
  "/cancel",
  requireAuth,
  asyncHandler(async (req, res) => {
    const current = (req as AuthedRequest).user;
    const stripe = getStripe();
    if (stripe && current.stripeSubscriptionId) {
      try {
        await stripe.subscriptions.cancel(current.stripeSubscriptionId);
      } catch (error) {
        const code = typeof error === "object" && error && "code" in error ? String((error as { code?: string }).code) : "";
        const message = error instanceof Error ? error.message : "";
        if (
          code !== "resource_missing" &&
          !/no such subscription/i.test(message) &&
          !/already canceled/i.test(message) &&
          !/already cancelled/i.test(message)
        ) {
          console.error("Stripe membership cancel failed", error);
          throw new HttpError(400, "Could not cancel membership right now. Try again in a moment.");
        }
      }
    }
    const user = await prisma.user.update({
      where: { id: current.id },
      data: {
        membershipStatus: "canceled",
        membershipSource: current.membershipSource,
        stripeSubscriptionId: null,
      },
    });
    res.json({ user: await toSessionUser(user) });
  }),
);

membershipRouter.post(
  "/stripe/checkout",
  requireAuth,
  asyncHandler(async (req, res) => {
    const stripe = getStripe();
    if (!stripe) {
      throw new HttpError(400, "Stripe Checkout is not configured");
    }
    const user = (req as AuthedRequest).user;
    try {
      let customerId = user.stripeCustomerId;
      if (!customerId) {
        const customer = await stripe.customers.create({
          email: user.email,
          name: user.name,
          address: user.country ? { country: user.country } : undefined,
          metadata: { userId: user.id, country: user.country },
        });
        customerId = customer.id;
        await prisma.user.update({ where: { id: user.id }, data: { stripeCustomerId: customerId } });
      }
      const membershipPriceCents = await getMembershipPriceCents();
      const catalogPriceId = env.stripePriceId;
      const useCatalogPrice = Boolean(catalogPriceId) && membershipPriceCents === 99;
      const returnTo = typeof req.body?.returnTo === "string" && req.body.returnTo.startsWith("/") ? req.body.returnTo : "";
      const successReturn = returnTo ? `&returnTo=${encodeURIComponent(returnTo)}` : "";
      const session = await stripe.checkout.sessions.create({
        mode: "subscription",
        customer: customerId,
        billing_address_collection: "required",
        automatic_tax: { enabled: true },
        customer_update: { address: "auto", name: "auto" },
        line_items: [
          useCatalogPrice
            ? { quantity: 1, price: catalogPriceId }
            : {
                quantity: 1,
                price_data: {
                  currency: "usd",
                  unit_amount: membershipPriceCents,
                  tax_behavior: "exclusive",
                  recurring: { interval: "month" },
                  product_data: {
                    name: "Bunny membership",
                    description: `${formatMembershipPrice(membershipPriceCents).replace("/month", " USD/month")} + applicable taxes and any legally required fees. Cards, bank accounts, Apple Pay, Google Pay, and Cash App Pay via Stripe.`,
                  },
                },
              },
        ],
        success_url: `${env.appUrl}/membership?stripe=success&session_id={CHECKOUT_SESSION_ID}${successReturn}`,
        cancel_url: `${env.appUrl}/membership?stripe=cancel${successReturn}`,
        metadata: { userId: user.id, currency: "USD" },
        subscription_data: { metadata: { userId: user.id, currency: "USD" } },
      });
      res.json({
        url: session.url,
        sessionId: session.id,
        currency: "USD",
        unitAmount: membershipPriceCents,
        priceAmount: await getMembershipPriceMajor(),
      });
    } catch (error) {
      if (error instanceof HttpError) throw error;
      console.error("Stripe membership checkout failed", error);
      throw new HttpError(400, "Could not start Stripe Checkout right now. Try again in a moment.");
    }
  }),
);

membershipRouter.get(
  "/stripe/verify",
  requireAuth,
  asyncHandler(async (req, res) => {
    const stripe = getStripe();
    if (!stripe) throw new HttpError(400, "Stripe Checkout is not configured");
    const sessionId = typeof req.query.session_id === "string" ? req.query.session_id : "";
    if (!sessionId) throw new HttpError(400, "session_id is required");
    const user = (req as AuthedRequest).user;
    try {
      const session = await stripe.checkout.sessions.retrieve(sessionId, { expand: ["subscription"] });
      const sessionUserId = session.metadata?.userId;
      const sessionCustomer = typeof session.customer === "string" ? session.customer : session.customer?.id;
      if (sessionUserId && sessionUserId !== user.id) throw new HttpError(403, "This checkout session belongs to another account");
      if (!sessionUserId && sessionCustomer && user.stripeCustomerId && sessionCustomer !== user.stripeCustomerId) {
        throw new HttpError(403, "This checkout session belongs to another account");
      }
      if (!checkoutSessionIsPaid(session)) throw new HttpError(400, "This checkout session is not paid yet");

      const subscription =
        typeof session.subscription === "object" && session.subscription
          ? session.subscription
          : typeof session.subscription === "string"
            ? await stripe.subscriptions.retrieve(session.subscription)
            : null;
      const activated = await activatePaidMembership({
        userId: user.id,
        source: "stripe",
        expiresAt: periodEndFromSubscription(subscription),
        stripeCustomerId: sessionCustomer,
        stripeSubscriptionId: typeof session.subscription === "string" ? session.subscription : subscription?.id,
        methodLabel: "Stripe Checkout",
        stripeSessionId: session.id,
      });
      res.json({
        user: await toSessionUser(activated.user),
        receipt: activated.payment ? serializeMembershipReceipt(activated.payment) : null,
        membership: await membershipPayload(activated.user),
      });
    } catch (error) {
      if (error instanceof HttpError) throw error;
      console.error("Stripe membership verify failed", error);
      throw new HttpError(400, "Could not verify Stripe payment right now. Try again in a moment.");
    }
  }),
);

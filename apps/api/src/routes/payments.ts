import { Router } from "express";
import { z } from "zod";
import { bankRailForCountry, stripeBankMethodForCountry } from "@bunny/shared";
import { prisma } from "../db.js";
import { env, stripeEnabled } from "../env.js";
import { asyncHandler, HttpError, routeParam } from "../lib/http.js";
import { assertNoRawBankNumbers, assertNoRawCardNumbers, demoBankToken, normalizeCashtag } from "../lib/ids.js";
import { ensureDefaultPaymentMethod, saveStripePaymentMethod, serializePaymentMethod, type StripePaymentMethodLike } from "../lib/methods.js";
import { releaseHeldPaymentsForWorker, serializeJobPayment } from "../lib/payments.js";
import { releaseHeldMarketplacePaymentsForSeller } from "../lib/marketplacePayments.js";

async function releaseHeldPayoutsForUser(userId: string) {
  await releaseHeldPaymentsForWorker(userId);
  await releaseHeldMarketplacePaymentsForSeller(userId);
}
import { getStripe, stripeConnectError, stripeSetupError, stripeTokens } from "../lib/stripe.js";
import { assertBankInput, assertCardInput } from "../lib/paymentInstruments.js";
import { toSessionUser } from "../lib/users.js";
import { requireAuth, requireMember, type AuthedRequest } from "../middleware/auth.js";
import { paymentRateLimit } from "../lib/rateLimit.js";
import { writeSecurityAudit } from "../lib/security.js";

export const paymentsRouter = Router();
paymentsRouter.use((req, res, next) => {
  if (req.method === "GET") {
    next();
    return;
  }
  paymentRateLimit(req, res, next);
});

type SetupMethodType = "card" | "link" | "cashapp" | "us_bank_account" | "bacs_debit" | "sepa_debit" | "acss_debit";

const SETUP_MODE_TYPES = new Set<SetupMethodType>([
  "card",
  "link",
  "cashapp",
  "us_bank_account",
  "bacs_debit",
  "sepa_debit",
  "acss_debit",
]);

function safeInternalPath(value: unknown) {
  if (typeof value !== "string") return "";
  const path = value.trim();
  if (!path.startsWith("/") || path.startsWith("//") || path.length > 300) return "";
  return path;
}

function walletSetupUrls(returnTo?: unknown) {
  const safeReturnTo = safeInternalPath(returnTo);
  const returnQuery = safeReturnTo ? `&returnTo=${encodeURIComponent(safeReturnTo)}` : "";
  return {
    success_url: `${env.appUrl}/wallet?setup=success&session_id={CHECKOUT_SESSION_ID}${returnQuery}`,
    cancel_url: `${env.appUrl}/wallet?setup=cancel${returnQuery}`,
  };
}

function readReturnTo(body: unknown) {
  if (!body || typeof body !== "object") return "";
  return safeInternalPath((body as { returnTo?: unknown }).returnTo);
}

function setupCurrency(user: { currency?: string | null }) {
  return (user.currency || "usd").toLowerCase();
}

function validSetupMethodTypes(types: string[]): SetupMethodType[] {
  const filtered = types.filter((type): type is SetupMethodType => SETUP_MODE_TYPES.has(type as SetupMethodType));
  return filtered.length ? Array.from(new Set(filtered)) : ["card"];
}

async function ensureStripeCustomer(user: AuthedRequest["user"]) {
  const stripe = getStripe();
  if (!stripe) throw new HttpError(400, "Stripe is not configured");
  if (user.stripeCustomerId) return { stripe, customerId: user.stripeCustomerId };
  const customer = await stripe.customers.create({
    email: user.email,
    name: user.name,
    metadata: { userId: user.id },
  });
  await prisma.user.update({ where: { id: user.id }, data: { stripeCustomerId: customer.id } });
  return { stripe, customerId: customer.id };
}

async function createSetupCheckoutSession(opts: {
  user: AuthedRequest["user"];
  methodTypes: string[];
  metadata?: Record<string, string>;
  bankMethod?: string;
  returnTo?: string;
}) {
  const { stripe, customerId } = await ensureStripeCustomer(opts.user);
  const requestedTypes = validSetupMethodTypes(opts.methodTypes);
  const cardWalletSetup = requestedTypes.includes("card") && requestedTypes.every((type) => type === "card" || type === "link");
  const methodTypes = cardWalletSetup ? Array.from(new Set<SetupMethodType>([...requestedTypes, "link"])) : requestedTypes;
  const currency = setupCurrency(opts.user);
  const urls = walletSetupUrls(opts.returnTo);
  const createSession = (types: SetupMethodType[]) =>
    stripe.checkout.sessions.create({
      mode: "setup",
      customer: customerId,
      currency,
      payment_method_types: types,
      payment_method_options:
        opts.bankMethod === "us_bank_account" || types.includes("us_bank_account")
          ? { us_bank_account: { financial_connections: { permissions: ["payment_method"] } } }
          : undefined,
      success_url: urls.success_url,
      cancel_url: urls.cancel_url,
      metadata: { userId: opts.user.id, ...(opts.metadata || {}) },
    });

  const withoutType = (types: SetupMethodType[], drop: SetupMethodType) => types.filter((type) => type !== drop);

  try {
    return await createSession(methodTypes);
  } catch (err) {
    let retryTypes = methodTypes;
    if (retryTypes.includes("cashapp")) {
      retryTypes = withoutType(retryTypes, "cashapp");
      try {
        return await createSession(retryTypes);
      } catch (retryErr) {
        err = retryErr;
      }
    }
    if (retryTypes.includes("link")) {
      try {
        return await createSession(withoutType(retryTypes, "link"));
      } catch (retryErr) {
        throw stripeSetupError(retryErr);
      }
    }
    throw stripeSetupError(err);
  }
}

paymentsRouter.get(
  "/methods",
  requireAuth,
  asyncHandler(async (req, res) => {
    const methods = await prisma.savedPaymentMethod.findMany({
      where: { userId: (req as AuthedRequest).user.id },
      orderBy: { createdAt: "desc" },
    });
    res.json({
      methods: methods.map(serializePaymentMethod),
      stripeEnabled: stripeEnabled(),
      demoEnabled: !stripeEnabled() || env.demoMembership,
      publishableKey: env.stripePublishableKey || null,
    });
  }),
);

paymentsRouter.post(
  "/methods/demo",
  requireAuth,
  requireMember,
  asyncHandler(async (req, res) => {
    if (stripeEnabled() && !env.demoMembership) {
      throw new HttpError(403, "Demo payment methods are disabled");
    }
    const body = z.object({ type: z.enum(["card", "cashapp"]) }).parse(req.body);
    const userId = (req as AuthedRequest).user.id;
    await prisma.savedPaymentMethod.updateMany({ where: { userId }, data: { isDefault: false } });
    const method = await prisma.savedPaymentMethod.create({
      data: {
        userId,
        type: body.type,
        brand: body.type === "card" ? "Demo Visa" : "Cash App Pay",
        last4: body.type === "card" ? "4242" : "APP",
        isDemo: true,
        isDefault: true,
      },
    });
    res.status(201).json({ method: serializePaymentMethod(method) });
  }),
);

paymentsRouter.post(
  "/methods/demo/bank",
  requireAuth,
  requireMember,
  asyncHandler(async (req, res) => {
    if (stripeEnabled() && !env.demoMembership) {
      throw new HttpError(403, "Demo payment methods are disabled");
    }
    try {
      assertNoRawBankNumbers(req.body);
    } catch {
      throw new HttpError(400, "Enter only bank name, account type, and last 4 digits");
    }
    const body = z
      .object({
        bankName: z.string().min(2).max(80),
        accountType: z.enum(["checking", "savings"]).optional(),
        last4: z.string().regex(/^\d{4}$/, "Last 4 digits must be exactly 4 numbers"),
        country: z.string().length(2).optional(),
        rail: z.enum(["ach", "sort_code", "sepa", "eft", "other"]).optional(),
      })
      .parse(req.body);
    const user = (req as AuthedRequest).user;
    const country = (body.country || user.country || "US").toUpperCase();
    const rail = body.rail || bankRailForCountry(country);
    await prisma.savedPaymentMethod.updateMany({ where: { userId: user.id }, data: { isDefault: false } });
    const method = await prisma.savedPaymentMethod.create({
      data: {
        userId: user.id,
        type: "bank_account",
        brand: body.bankName.trim(),
        bankName: body.bankName.trim(),
        accountType: body.accountType || "",
        country,
        rail,
        last4: body.last4,
        isDemo: true,
        isDefault: true,
        stripePaymentMethodId: demoBankToken(),
      },
    });
    res.status(201).json({ method: serializePaymentMethod(method) });
  }),
);

paymentsRouter.post(
  "/methods/setup",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    try {
      const bankMethod = stripeBankMethodForCountry(user.country);
      const methodTypes = Array.from(
        new Set(["card", ...(user.country === "US" ? ["cashapp", "us_bank_account"] : [bankMethod])]),
      );
      const session = await createSetupCheckoutSession({
        user,
        methodTypes,
        bankMethod: user.country === "US" ? "us_bank_account" : bankMethod,
        returnTo: readReturnTo(req.body),
      });
      res.json({ url: session.url });
    } catch (err) {
      if (err instanceof HttpError) throw err;
      throw stripeSetupError(err);
    }
  }),
);

paymentsRouter.post(
  "/methods/bank/setup",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    try {
      const bankMethod = stripeBankMethodForCountry(user.country);
      const session = await createSetupCheckoutSession({
        user,
        methodTypes: [bankMethod === "card" ? "card" : bankMethod],
        metadata: { purpose: "bank_link" },
        bankMethod,
        returnTo: readReturnTo(req.body),
      });
      res.json({ url: session.url });
    } catch (err) {
      if (err instanceof HttpError) throw err;
      throw stripeSetupError(err);
    }
  }),
);

paymentsRouter.post(
  "/methods/setup-session",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    const body = z
      .object({
        methodType: z.enum(["card", "link", "cashapp", "us_bank_account", "bacs_debit", "sepa_debit", "acss_debit"]).optional(),
        methodTypes: z
          .array(z.enum(["card", "link", "cashapp", "us_bank_account", "bacs_debit", "sepa_debit", "acss_debit"]))
          .optional(),
        returnTo: z.string().max(300).optional(),
      })
      .parse(req.body ?? {});
    const methodTypes = body.methodTypes?.length ? body.methodTypes : [body.methodType || "card"];
    try {
      const session = await createSetupCheckoutSession({
        user,
        methodTypes,
        metadata: { purpose: methodTypes.every((type) => type === "card" || type === "link") ? "card_setup" : "payment_method_setup" },
        bankMethod: methodTypes.find((type) => type !== "card" && type !== "link" && type !== "cashapp"),
        returnTo: body.returnTo,
      });
      res.json({ url: session.url });
    } catch (err) {
      if (err instanceof HttpError) throw err;
      throw stripeSetupError(err);
    }
  }),
);

paymentsRouter.post(
  "/methods/card",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    const body = z
      .object({
        cardholderName: z.string().min(2).max(80),
        cardNumber: z.string().min(12).max(24),
        expiry: z.string().min(4).max(7),
        cvc: z.string().min(3).max(4),
        stripePaymentMethodId: z.string().optional(),
        stripeToken: z.string().optional(),
      })
      .parse(req.body ?? {});
    const card = assertCardInput(body);
    if (stripeEnabled()) {
      throw new HttpError(
        400,
        "Save cards with Stripe Checkout setup at /api/payments/methods/setup-session. Bunny never accepts raw card numbers when Stripe is enabled.",
        "STRIPE_CHECKOUT_REQUIRED",
      );
    }
    const stripe = getStripe();
    if (stripe) {
      throw new HttpError(
        400,
        "Save cards with Stripe Checkout setup at /api/payments/methods/setup-session. Bunny never accepts raw card numbers when Stripe is enabled.",
        "STRIPE_CHECKOUT_REQUIRED",
      );
    }
    await prisma.savedPaymentMethod.updateMany({ where: { userId: user.id }, data: { isDefault: false } });
    const method = await prisma.savedPaymentMethod.create({
      data: {
        userId: user.id,
        type: "card",
        brand: card.brand,
        last4: card.last4,
        isDemo: true,
        isDefault: true,
      },
    });
    await writeSecurityAudit({
      actorId: user.id,
      action: "payment_method_added",
      targetType: "payment_method",
      targetId: method.id,
      details: `Saved ${method.brand || "card"} ending ${method.last4}`,
    });
    res.status(201).json({ method: serializePaymentMethod(method) });
  }),
);

paymentsRouter.post(
  "/methods/bank",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    const body = z
      .object({
        accountHolderName: z.string().min(2).max(80),
        routingNumber: z.string().min(1).max(12),
        accountNumber: z.string().min(1).max(20),
        confirmAccountNumber: z.string().min(1).max(20),
        accountType: z.enum(["checking", "savings"]),
        country: z.string().length(2).optional(),
        stripePaymentMethodId: z.string().optional(),
        stripeToken: z.string().optional(),
      })
      .parse(req.body ?? {});
    const bank = assertBankInput(body);
    const country = (body.country || user.country || "US").toUpperCase();
    const stripe = getStripe();
    if (stripe) {
      try {
        const { customerId } = await ensureStripeCustomer(user);
        let paymentMethodId = body.stripePaymentMethodId || "";
        if (!paymentMethodId) {
          const token = body.stripeToken
            ? { id: body.stripeToken }
            : await stripeTokens(stripe).create({
                bank_account: {
                  country,
                  currency: (user.currency || "usd").toLowerCase(),
                  account_holder_name: bank.accountHolderName,
                  account_holder_type: "individual",
                  routing_number: bank.routingNumber,
                  account_number: bank.accountNumber,
                },
              });
          const created = await stripe.paymentMethods.create({
            type: "us_bank_account",
            us_bank_account: { account_holder_type: "individual" },
            billing_details: { name: bank.accountHolderName },
          } as never).catch(async () => {
            return stripe.customers.createSource(customerId, { source: token.id });
          });
          paymentMethodId = "id" in created ? String(created.id) : "";
          if (paymentMethodId.startsWith("pm_")) {
            await stripe.paymentMethods.attach(paymentMethodId, { customer: customerId });
            const pm = await stripe.paymentMethods.retrieve(paymentMethodId);
            const saved = await saveStripePaymentMethod(user.id, pm, { makeDefault: true });
            await writeSecurityAudit({
              actorId: user.id,
              action: "payment_method_added",
              targetType: "payment_method",
              targetId: saved.id,
              details: `Saved bank account ending ${saved.last4}`,
            });
            res.status(201).json({ method: serializePaymentMethod(saved) });
            return;
          }
        } else {
          await stripe.paymentMethods.attach(paymentMethodId, { customer: customerId });
          const pm = await stripe.paymentMethods.retrieve(paymentMethodId);
          const saved = await saveStripePaymentMethod(user.id, pm, { makeDefault: true });
          await writeSecurityAudit({
            actorId: user.id,
            action: "payment_method_added",
            targetType: "payment_method",
            targetId: saved.id,
            details: `Saved bank account ending ${saved.last4}`,
          });
          res.status(201).json({ method: serializePaymentMethod(saved) });
          return;
        }
      } catch (err) {
        if (err instanceof HttpError) throw err;
        throw stripeSetupError(err);
      }
    }
    await prisma.savedPaymentMethod.updateMany({ where: { userId: user.id }, data: { isDefault: false } });
    const method = await prisma.savedPaymentMethod.create({
      data: {
        userId: user.id,
        type: "bank_account",
        brand: "Bank account",
        bankName: "Bank account",
        accountType: bank.accountType,
        country,
        rail: bankRailForCountry(country),
        last4: bank.last4,
        isDemo: !stripeEnabled(),
        isDefault: true,
        stripePaymentMethodId: demoBankToken(),
      },
    });
    await writeSecurityAudit({
      actorId: user.id,
      action: "payment_method_added",
      targetType: "payment_method",
      targetId: method.id,
      details: `Saved bank account ending ${method.last4}`,
    });
    res.status(201).json({ method: serializePaymentMethod(method) });
  }),
);

function stripeCustomerId(value: unknown) {
  if (typeof value === "string") return value;
  if (value && typeof value === "object" && "id" in value && typeof (value as { id?: unknown }).id === "string") {
    return (value as { id: string }).id;
  }
  return "";
}

async function resolveStripePaymentMethod(paymentMethod: unknown) {
  const stripe = getStripe();
  if (!stripe || !paymentMethod) return null;
  if (typeof paymentMethod === "string") {
    return (await stripe.paymentMethods.retrieve(paymentMethod)) as StripePaymentMethodLike;
  }
  if (typeof paymentMethod === "object" && paymentMethod && "id" in paymentMethod) {
    const pm = paymentMethod as StripePaymentMethodLike;
    if (pm.type) return pm;
    return (await stripe.paymentMethods.retrieve(pm.id)) as StripePaymentMethodLike;
  }
  return null;
}

async function attachPaymentMethodIfNeeded(customerId: string, pm: StripePaymentMethodLike) {
  const stripe = getStripe();
  if (!stripe) throw new HttpError(400, "Stripe is not configured");
  const attachedTo = stripeCustomerId(pm.customer);
  if (attachedTo === customerId) return pm;
  try {
    const attached = await stripe.paymentMethods.attach(pm.id, { customer: customerId });
    return (attached || pm) as StripePaymentMethodLike;
  } catch {
    return ((await stripe.paymentMethods.retrieve(pm.id)) as StripePaymentMethodLike) || pm;
  }
}

async function syncCheckoutSetupSession(user: AuthedRequest["user"], sessionId: string) {
  const stripe = getStripe();
  if (!stripe) throw new HttpError(400, "Stripe is not configured");
  const session = await stripe.checkout.sessions.retrieve(sessionId, { expand: ["setup_intent.payment_method"] });
  const sessionCustomerId = stripeCustomerId(session.customer);
  const ownsSession =
    (user.stripeCustomerId && sessionCustomerId === user.stripeCustomerId) || session.metadata?.userId === user.id;
  if (!ownsSession) throw new HttpError(403, "That Stripe setup session does not belong to this account");
  let customerId = user.stripeCustomerId || sessionCustomerId;
  if (!customerId) {
    const ensured = await ensureStripeCustomer(user);
    customerId = ensured.customerId;
  } else if (!user.stripeCustomerId) {
    await prisma.user.update({ where: { id: user.id }, data: { stripeCustomerId: customerId } });
  }
  const setupIntent = session.setup_intent;
  const setupIntentId = typeof setupIntent === "string" ? setupIntent : setupIntent?.id;
  let paymentMethod: unknown =
    setupIntent && typeof setupIntent === "object" ? setupIntent.payment_method : undefined;
  if (!paymentMethod && setupIntentId) {
    const retrieved = await stripe.setupIntents.retrieve(setupIntentId, { expand: ["payment_method"] });
    paymentMethod = retrieved.payment_method;
  }
  const pm = await resolveStripePaymentMethod(paymentMethod);
  if (!pm) return customerId;
  const attached = await attachPaymentMethodIfNeeded(customerId, pm);
  await saveStripePaymentMethod(user.id, attached, { makeDefault: true });
  return customerId;
}

async function listCustomerPaymentMethods(customerId: string, country?: string | null) {
  const stripe = getStripe();
  if (!stripe) throw new HttpError(400, "Stripe is not configured");
  const customers = stripe.customers as
    | (typeof stripe.customers & {
        listPaymentMethods?: (id: string, params?: { limit?: number }) => Promise<{ data: StripePaymentMethodLike[] }>;
      })
    | undefined;
  if (customers && typeof customers.listPaymentMethods === "function") {
    try {
      const listed = await customers.listPaymentMethods(customerId, { limit: 100 });
      return listed.data;
    } catch {
      // Fall back to per-type listing when the all-methods endpoint is unavailable.
    }
  }
  const bankMethod = stripeBankMethodForCountry(country || "US");
  const types = Array.from(new Set(["card", "us_bank_account", "cashapp", "link", bankMethod]));
  const methods: StripePaymentMethodLike[] = [];
  const seen = new Set<string>();
  for (const type of types) {
    try {
      const listed = await stripe.paymentMethods.list({
        customer: customerId,
        type: type as "card" | "link" | "us_bank_account" | "cashapp" | "bacs_debit" | "sepa_debit" | "acss_debit",
        limit: 100,
      });
      for (const pm of listed.data) {
        if (seen.has(pm.id)) continue;
        seen.add(pm.id);
        methods.push(pm);
      }
    } catch (err) {
      if (type === "card" || type === "us_bank_account") throw err;
    }
  }
  return methods;
}

async function syncCustomerPaymentMethods(userId: string, customerId: string, country?: string | null) {
  const listed = await listCustomerPaymentMethods(customerId, country);
  for (const pm of listed) {
    await saveStripePaymentMethod(userId, pm, { makeDefault: false });
  }
  await ensureDefaultPaymentMethod(userId);
}

paymentsRouter.post(
  "/methods/sync",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    const stripe = getStripe();
    if (!stripe) throw new HttpError(400, "Stripe is not configured");
    const body = z.object({ sessionId: z.string().min(1).max(200).optional() }).parse(req.body ?? {});
    try {
      let customerId = user.stripeCustomerId;
      if (body.sessionId) {
        customerId = (await syncCheckoutSetupSession(user, body.sessionId)) || customerId;
      }
      if (customerId) {
        await syncCustomerPaymentMethods(user.id, customerId, user.country);
      }
    } catch (err) {
      if (err instanceof HttpError) throw err;
      throw stripeSetupError(err);
    }
    const methods = await prisma.savedPaymentMethod.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
    });
    res.json({ methods: methods.map(serializePaymentMethod) });
  }),
);

paymentsRouter.delete(
  "/methods/:id",
  requireAuth,
  asyncHandler(async (req, res) => {
    const method = await prisma.savedPaymentMethod.findUnique({ where: { id: routeParam(req.params.id) } });
    if (!method || method.userId !== (req as AuthedRequest).user.id) {
      throw new HttpError(404, "Payment method not found");
    }
    const stripe = getStripe();
    if (stripe && method.stripePaymentMethodId && !method.isDemo && !method.stripePaymentMethodId.startsWith("demo_")) {
      try {
        await stripe.paymentMethods.detach(method.stripePaymentMethodId);
      } catch {
        // Local removal still succeeds if Stripe is unavailable or the method is already detached.
      }
    }
    await prisma.savedPaymentMethod.delete({ where: { id: method.id } });
    await writeSecurityAudit({
      actorId: (req as AuthedRequest).user.id,
      action: "payment_method_removed",
      targetType: "payment_method",
      targetId: method.id,
      details: `Removed payment method ending ${method.last4}`,
    });
    res.json({ ok: true });
  }),
);

paymentsRouter.get(
  "/earnings",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    const payments = await prisma.jobPayment.findMany({
      where: { workerId: user.id },
      include: { job: true, hirer: true, worker: true },
      orderBy: { createdAt: "desc" },
    });
    const serialized = payments.map(serializeJobPayment);
    const pending = serialized.filter((p) =>
      ["held", "held_in_escrow", "authorized", "disputed"].includes(p.status),
    );
    const paid = serialized.filter((p) => p.status === "released" || p.status === "partially_refunded");
    res.json({
      earnings: {
        pendingTotal: pending.reduce((sum, p) => sum + p.amount, 0),
        paidTotal: paid.reduce((sum, p) => sum + p.amount, 0),
        pending,
        paid,
        payoutAccountStatus: user.payoutAccountStatus,
        payoutCashtag: user.payoutCashtag,
        payoutBankNickname: user.payoutBankNickname,
        payoutBankName: user.payoutBankName,
        payoutAccountType: user.payoutAccountType,
        payoutLast4: user.payoutLast4,
        payoutCountry: user.payoutCountry,
        payoutRail: user.payoutRail,
        stripeConnectEnabled: stripeEnabled(),
        demoEnabled: !stripeEnabled() || env.demoMembership,
      },
    });
  }),
);

paymentsRouter.get(
  "/receipts",
  requireAuth,
  asyncHandler(async (req, res) => {
    const userId = (req as AuthedRequest).user.id;
    const payments = await prisma.jobPayment.findMany({
      where: { OR: [{ hirerId: userId }, { workerId: userId }] },
      include: { job: true, hirer: true, worker: true },
      orderBy: { createdAt: "desc" },
    });
    res.json({ receipts: payments.map(serializeJobPayment) });
  }),
);

paymentsRouter.post(
  "/payouts/bank",
  requireAuth,
  asyncHandler(async (req, res) => {
    const current = (req as AuthedRequest).user;
    const body = z
      .object({
        accountHolderName: z.string().min(2).max(80),
        routingNumber: z.string().min(1).max(12),
        accountNumber: z.string().min(1).max(20),
        confirmAccountNumber: z.string().min(1).max(20),
        accountType: z.enum(["checking", "savings"]),
        country: z.string().length(2).optional(),
        cashtag: z.string().optional(),
        stripeToken: z.string().optional(),
      })
      .parse(req.body ?? {});
    const bank = assertBankInput(body);
    const country = (body.country || current.country || "US").toUpperCase();
    const stripe = getStripe();
    let bankName = "Bank account";
    let tokenId = demoBankToken();
    if (stripe) {
      try {
        const token = body.stripeToken
          ? await stripeTokens(stripe).retrieve(body.stripeToken)
          : await stripeTokens(stripe).create({
              bank_account: {
                country,
                currency: (current.currency || "usd").toLowerCase(),
                account_holder_name: bank.accountHolderName,
                account_holder_type: "individual",
                routing_number: bank.routingNumber,
                account_number: bank.accountNumber,
              },
            });
        tokenId = token.id;
        bankName = (token as { bank_account?: { bank_name?: string } }).bank_account?.bank_name || bankName;
        let accountId = current.stripeConnectAccountId;
        if (!accountId) {
          const account = await stripe.accounts.create({
            type: "custom",
            country,
            email: current.email,
            capabilities: { transfers: { requested: true } },
            business_type: "individual",
            metadata: { userId: current.id },
          });
          accountId = account.id;
        }
        await stripe.accounts.createExternalAccount(accountId, { external_account: token.id });
        await prisma.user.update({
          where: { id: current.id },
          data: { stripeConnectAccountId: accountId },
        });
      } catch (err) {
        if (err instanceof HttpError) throw err;
        throw stripeConnectError(err);
      }
    }
    const user = await prisma.user.update({
      where: { id: current.id },
      data: {
        payoutAccountStatus: "active",
        payoutBankName: bankName,
        payoutAccountType: bank.accountType,
        payoutLast4: bank.last4,
        payoutCountry: country,
        payoutRail: bankRailForCountry(country),
        payoutBankNickname: `${bankName} ${bank.accountType}`,
        payoutBankToken: tokenId,
        payoutCashtag: body.cashtag ? normalizeCashtag(body.cashtag) : current.payoutCashtag,
      },
    });
    await releaseHeldPayoutsForUser(user.id);
    res.json({ user: await toSessionUser(user) });
  }),
);

paymentsRouter.post(
  "/payouts/card",
  requireAuth,
  asyncHandler(async (req, res) => {
    const current = (req as AuthedRequest).user;
    const body = z
      .object({
        cardholderName: z.string().min(2).max(80),
        cardNumber: z.string().min(12).max(24),
        expiry: z.string().min(4).max(7),
        cvc: z.string().min(3).max(4),
        country: z.string().length(2).optional(),
        cashtag: z.string().optional(),
        stripeToken: z.string().optional(),
      })
      .parse(req.body ?? {});
    const card = assertCardInput(body);
    const country = (body.country || current.country || "US").toUpperCase();
    if (stripeEnabled() || getStripe()) {
      throw new HttpError(
        400,
        "Add payout debit cards through Stripe Express onboarding at /api/payments/payouts/connect. Bunny never accepts raw card numbers when Stripe is enabled.",
        "STRIPE_CONNECT_REQUIRED",
      );
    }
    const tokenId = demoBankToken();
    const brand = card.brand;
    const user = await prisma.user.update({
      where: { id: current.id },
      data: {
        payoutAccountStatus: "active",
        payoutBankName: brand,
        payoutAccountType: "debit",
        payoutLast4: card.last4,
        payoutCountry: country,
        payoutRail: "card",
        payoutBankNickname: `${brand} debit`,
        payoutBankToken: tokenId,
        payoutCashtag: body.cashtag ? normalizeCashtag(body.cashtag) : current.payoutCashtag,
      },
    });
    await releaseHeldPayoutsForUser(user.id);
    res.json({ user: await toSessionUser(user) });
  }),
);

paymentsRouter.post(
  "/payouts/method",
  requireAuth,
  asyncHandler(async (req, res) => {
    try {
      assertNoRawBankNumbers(req.body);
      assertNoRawCardNumbers(req.body);
    } catch {
      throw new HttpError(400, "Enter only display details such as bank or card name and last 4 digits");
    }
    const body = z
      .discriminatedUnion("methodType", [
        z.object({
          methodType: z.literal("bank"),
          bankName: z.string().min(2).max(80),
          accountType: z.enum(["checking", "savings"]),
          last4: z.string().regex(/^\d{4}$/, "Last 4 digits must be exactly 4 numbers"),
          country: z.string().length(2).optional(),
          rail: z.enum(["ach", "sort_code", "sepa", "eft", "other"]).optional(),
          cashtag: z.string().optional(),
        }),
        z.object({
          methodType: z.literal("card"),
          cardBrand: z.string().min(2).max(40),
          last4: z.string().regex(/^\d{4}$/, "Last 4 digits must be exactly 4 numbers"),
          country: z.string().length(2).optional(),
          cashtag: z.string().optional(),
        }),
      ])
      .parse(req.body);
    const current = (req as AuthedRequest).user;
    const country = (body.country || current.country || "US").toUpperCase();
    const cashtag =
      country === "US" && body.cashtag ? normalizeCashtag(body.cashtag) : body.cashtag ? normalizeCashtag(body.cashtag) : current.payoutCashtag;
    const user = await prisma.user.update({
      where: { id: current.id },
      data:
        body.methodType === "bank"
          ? {
              payoutAccountStatus: "active",
              payoutBankName: body.bankName.trim(),
              payoutAccountType: body.accountType,
              payoutLast4: body.last4,
              payoutCountry: country,
              payoutRail: body.rail || bankRailForCountry(country),
              payoutBankNickname: `${body.bankName.trim()} ${body.rail || bankRailForCountry(country)}`,
              payoutBankToken: demoBankToken(),
              payoutCashtag: cashtag,
            }
          : {
              payoutAccountStatus: "active",
              payoutBankName: body.cardBrand.trim(),
              payoutAccountType: "debit",
              payoutLast4: body.last4,
              payoutCountry: country,
              payoutRail: "card",
              payoutBankNickname: `${body.cardBrand.trim()} debit`,
              payoutBankToken: demoBankToken(),
              payoutCashtag: cashtag,
            },
    });
    await releaseHeldPayoutsForUser(user.id);
    res.json({ user: await toSessionUser(user) });
  }),
);

paymentsRouter.post(
  "/payouts/demo",
  requireAuth,
  asyncHandler(async (req, res) => {
    if (stripeEnabled() && !env.demoMembership) {
      throw new HttpError(403, "Demo payout accounts are disabled");
    }
    try {
      assertNoRawBankNumbers(req.body);
    } catch {
      throw new HttpError(400, "Enter only bank name, account type, and last 4 digits");
    }
    const body = z
      .object({
        cashtag: z.string().optional(),
        bankNickname: z.string().optional(),
        bankName: z.string().optional(),
        accountType: z.enum(["checking", "savings"]).optional(),
        last4: z.string().regex(/^\d{4}$/).optional(),
      })
      .parse(req.body ?? {});
    const user = await prisma.user.update({
      where: { id: (req as AuthedRequest).user.id },
      data: {
        payoutAccountStatus: "active",
        payoutCashtag: body.cashtag ? normalizeCashtag(body.cashtag) : "",
        payoutBankNickname: body.bankNickname?.trim() || body.bankName?.trim() || "Demo payout account",
        payoutBankName: body.bankName?.trim() || "",
        payoutAccountType: body.accountType || "",
        payoutLast4: body.last4 || "",
        payoutBankToken: demoBankToken(),
      },
    });
    await releaseHeldPayoutsForUser(user.id);
    res.json({ user: await toSessionUser(user) });
  }),
);

paymentsRouter.post(
  "/payouts/demo/bank",
  requireAuth,
  asyncHandler(async (req, res) => {
    if (stripeEnabled() && !env.demoMembership) {
      throw new HttpError(403, "Demo payout accounts are disabled");
    }
    try {
      assertNoRawBankNumbers(req.body);
    } catch {
      throw new HttpError(400, "Enter only bank name, account type, and last 4 digits");
    }
    const body = z
      .object({
        bankName: z.string().min(2).max(80),
        accountType: z.enum(["checking", "savings"]).optional(),
        last4: z.string().regex(/^\d{4}$/, "Last 4 digits must be exactly 4 numbers"),
        country: z.string().length(2).optional(),
        rail: z.enum(["ach", "sort_code", "sepa", "eft", "other"]).optional(),
        cashtag: z.string().optional(),
      })
      .parse(req.body);
    const current = (req as AuthedRequest).user;
    const country = (body.country || current.country || "US").toUpperCase();
    const rail = body.rail || bankRailForCountry(country);
    const user = await prisma.user.update({
      where: { id: current.id },
      data: {
        payoutAccountStatus: "active",
        payoutBankName: body.bankName.trim(),
        payoutAccountType: body.accountType || "",
        payoutLast4: body.last4,
        payoutCountry: country,
        payoutRail: rail,
        payoutBankNickname: `${body.bankName.trim()} ${rail}`,
        payoutBankToken: demoBankToken(),
        payoutCashtag: body.cashtag ? normalizeCashtag(body.cashtag) : undefined,
      },
    });
    await releaseHeldPayoutsForUser(user.id);
    res.json({ user: await toSessionUser(user) });
  }),
);

paymentsRouter.post(
  "/payouts/connect",
  requireAuth,
  asyncHandler(async (req, res) => {
    const stripe = getStripe();
    if (!stripe) throw new HttpError(400, "Stripe Connect is not configured");
    const user = (req as AuthedRequest).user;
    try {
      let accountId = user.stripeConnectAccountId;
      if (!accountId) {
        const account = await stripe.accounts.create({
          type: "express",
          country: (user.country || env.stripeConnectCountry || "US").toUpperCase(),
          email: user.email,
          capabilities: { transfers: { requested: true } },
          metadata: { userId: user.id },
        });
        accountId = account.id;
        await prisma.user.update({
          where: { id: user.id },
          data: { stripeConnectAccountId: accountId, payoutAccountStatus: "pending" },
        });
      }
      const link = await stripe.accountLinks.create({
        account: accountId,
        refresh_url: `${env.appUrl}/wallet?connect=refresh`,
        return_url: `${env.appUrl}/wallet?connect=return`,
        type: "account_onboarding",
      });
      if (!link.url) throw new HttpError(502, "Stripe Connect did not return an onboarding link", "STRIPE_CONNECT_ERROR");
      res.json({ url: link.url });
    } catch (err) {
      if (err instanceof HttpError) throw err;
      throw stripeConnectError(err);
    }
  }),
);

paymentsRouter.post(
  "/payouts/connect/refresh",
  requireAuth,
  asyncHandler(async (req, res) => {
    const stripe = getStripe();
    const user = (req as AuthedRequest).user;
    if (!stripe || !user.stripeConnectAccountId) {
      return res.json({ user: await toSessionUser(user) });
    }
    try {
      const account = await stripe.accounts.retrieve(user.stripeConnectAccountId);
      const active = Boolean(account.payouts_enabled || account.charges_enabled);
      const external = await stripe.accounts.listExternalAccounts(user.stripeConnectAccountId, {
        object: "bank_account",
        limit: 1,
      });
      const bank = external.data[0] as { bank_name?: string; last4?: string; account_type?: string } | undefined;
      const updated = await prisma.user.update({
        where: { id: user.id },
        data: {
          payoutAccountStatus: active ? "active" : "pending",
          payoutBankName: bank?.bank_name || user.payoutBankName,
          payoutLast4: bank?.last4 || user.payoutLast4,
          payoutAccountType: bank?.account_type || user.payoutAccountType,
          payoutCountry: user.country,
          payoutRail: bankRailForCountry(user.country),
          payoutBankNickname: bank?.bank_name
            ? `${bank.bank_name}${bank.last4 ? ` •••• ${bank.last4}` : ""}`
            : user.payoutBankNickname,
        },
      });
      if (active) await releaseHeldPayoutsForUser(user.id);
      res.json({ user: await toSessionUser(updated) });
    } catch (err) {
      if (err instanceof HttpError) throw err;
      throw stripeConnectError(err);
    }
  }),
);

async function clearPayoutAccount(userId: string) {
  const current = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  const stripe = getStripe();
  if (stripe && current.stripeConnectAccountId) {
    try {
      await stripe.accounts.del(current.stripeConnectAccountId);
    } catch {
      // Local disconnect still succeeds if Stripe cannot delete the connected account.
    }
  }
  const user = await prisma.user.update({
    where: { id: userId },
    data: {
      stripeConnectAccountId: null,
      payoutAccountStatus: "none",
      payoutCashtag: "",
      payoutBankNickname: "",
      payoutBankName: "",
      payoutAccountType: "",
      payoutLast4: "",
      payoutCountry: "",
      payoutRail: "",
      payoutBankToken: "",
    },
  });
  return toSessionUser(user);
}

paymentsRouter.delete(
  "/payouts",
  requireAuth,
  asyncHandler(async (req, res) => {
    res.json({ user: await clearPayoutAccount((req as AuthedRequest).user.id) });
  }),
);

paymentsRouter.delete(
  "/payouts/connect",
  requireAuth,
  asyncHandler(async (req, res) => {
    res.json({ user: await clearPayoutAccount((req as AuthedRequest).user.id) });
  }),
);

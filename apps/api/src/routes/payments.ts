import { Router } from "express";
import { z } from "zod";
import { bankRailForCountry, stripeBankMethodForCountry } from "@bunny/shared";
import { prisma } from "../db.js";
import { env, stripeEnabled } from "../env.js";
import { asyncHandler, HttpError, routeParam } from "../lib/http.js";
import { assertNoRawBankNumbers, assertNoRawCardNumbers, demoBankToken, normalizeCashtag } from "../lib/ids.js";
import { ensureDefaultPaymentMethod, saveStripePaymentMethod, serializePaymentMethod } from "../lib/methods.js";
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

type SetupMethodType = "card" | "cashapp" | "us_bank_account" | "bacs_debit" | "sepa_debit" | "acss_debit";

const SETUP_MODE_TYPES = new Set<SetupMethodType>([
  "card",
  "cashapp",
  "us_bank_account",
  "bacs_debit",
  "sepa_debit",
  "acss_debit",
]);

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
}) {
  const { stripe, customerId } = await ensureStripeCustomer(opts.user);
  const methodTypes = validSetupMethodTypes(opts.methodTypes);
  const currency = setupCurrency(opts.user);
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
      success_url: `${env.appUrl}/wallet?setup=success`,
      cancel_url: `${env.appUrl}/wallet?setup=cancel`,
      metadata: { userId: opts.user.id, ...(opts.metadata || {}) },
    });

  try {
    return await createSession(methodTypes);
  } catch (err) {
    if (methodTypes.includes("cashapp")) {
      try {
        return await createSession(methodTypes.filter((type) => type !== "cashapp"));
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
    const stripe = getStripe();
    if (stripe) {
      try {
        const { customerId } = await ensureStripeCustomer(user);
        let paymentMethodId = body.stripePaymentMethodId || "";
        if (!paymentMethodId && body.stripeToken) {
          const created = await stripe.paymentMethods.create({
            type: "card",
            card: { token: body.stripeToken },
          });
          paymentMethodId = created.id;
        }
        if (!paymentMethodId) {
          const token = await stripeTokens(stripe).create({
            card: {
              number: card.cardNumber,
              exp_month: card.expiry.month,
              exp_year: card.expiry.year,
              cvc: card.cvc,
              name: card.cardholderName,
            },
          });
          const created = await stripe.paymentMethods.create({
            type: "card",
            card: { token: token.id },
          });
          paymentMethodId = created.id;
        }
        await stripe.paymentMethods.attach(paymentMethodId, { customer: customerId });
        const pm = await stripe.paymentMethods.retrieve(paymentMethodId);
        const saved = await saveStripePaymentMethod(user.id, pm, { makeDefault: true });
        await writeSecurityAudit({
          actorId: user.id,
          action: "payment_method_added",
          targetType: "payment_method",
          targetId: saved.id,
          details: `Saved ${saved.brand || "card"} ending ${saved.last4}`,
        });
        res.status(201).json({ method: serializePaymentMethod(saved) });
        return;
      } catch (err) {
        if (err instanceof HttpError) throw err;
        throw stripeSetupError(err);
      }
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

paymentsRouter.post(
  "/methods/sync",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    const stripe = getStripe();
    if (!stripe) throw new HttpError(400, "Stripe is not configured");
    if (user.stripeCustomerId) {
      try {
        const listed = await stripe.paymentMethods.list({
          customer: user.stripeCustomerId,
          limit: 100,
        });
        for (const pm of listed.data) {
          await saveStripePaymentMethod(user.id, pm, { makeDefault: false });
        }
        await ensureDefaultPaymentMethod(user.id);
      } catch (err) {
        if (err instanceof HttpError) throw err;
        throw stripeSetupError(err);
      }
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
    const stripe = getStripe();
    let tokenId = demoBankToken();
    let brand = card.brand;
    if (stripe) {
      try {
        const token = body.stripeToken
          ? await stripeTokens(stripe).retrieve(body.stripeToken)
          : await stripeTokens(stripe).create({
              card: {
                number: card.cardNumber,
                exp_month: card.expiry.month,
                exp_year: card.expiry.year,
                cvc: card.cvc,
                name: card.cardholderName,
                currency: (current.currency || "usd").toLowerCase(),
              },
            });
        tokenId = token.id;
        brand = (token as { card?: { brand?: string } }).card?.brand || brand;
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

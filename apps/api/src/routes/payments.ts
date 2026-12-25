import { Router } from "express";
import { z } from "zod";
import { bankRailForCountry, stripeBankMethodForCountry } from "@bunny/shared";
import { prisma } from "../db.js";
import { env, stripeEnabled } from "../env.js";
import { asyncHandler, HttpError, routeParam } from "../lib/http.js";
import { assertNoRawBankNumbers, demoBankToken, normalizeCashtag } from "../lib/ids.js";
import { serializePaymentMethod } from "../lib/methods.js";
import { releaseHeldPaymentsForWorker, serializeJobPayment } from "../lib/payments.js";
import { getStripe, stripeConnectError } from "../lib/stripe.js";
import { toSessionUser } from "../lib/users.js";
import { requireAuth, requireMember, type AuthedRequest } from "../middleware/auth.js";

export const paymentsRouter = Router();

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
  requireMember,
  asyncHandler(async (req, res) => {
    const stripe = getStripe();
    if (!stripe) throw new HttpError(400, "Stripe is not configured");
    const user = (req as AuthedRequest).user;
    let customerId = user.stripeCustomerId;
    if (!customerId) {
      const customer = await stripe.customers.create({
        email: user.email,
        name: user.name,
        metadata: { userId: user.id },
      });
      customerId = customer.id;
      await prisma.user.update({ where: { id: user.id }, data: { stripeCustomerId: customerId } });
    }
    const bankMethod = stripeBankMethodForCountry(user.country);
    const methodTypes = Array.from(
      new Set(["card", ...(user.country === "US" ? ["cashapp", "us_bank_account"] : [bankMethod])]),
    ) as Array<"card" | "cashapp" | "us_bank_account" | "bacs_debit" | "sepa_debit" | "acss_debit">;
    const session = await stripe.checkout.sessions.create({
      mode: "setup",
      customer: customerId,
      payment_method_types: methodTypes,
      payment_method_options:
        user.country === "US"
          ? { us_bank_account: { financial_connections: { permissions: ["payment_method"] } } }
          : undefined,
      success_url: `${env.appUrl}/wallet?setup=success`,
      cancel_url: `${env.appUrl}/wallet?setup=cancel`,
      metadata: { userId: user.id },
    });
    res.json({ url: session.url });
  }),
);

paymentsRouter.post(
  "/methods/bank/setup",
  requireAuth,
  requireMember,
  asyncHandler(async (req, res) => {
    const stripe = getStripe();
    if (!stripe) throw new HttpError(400, "Stripe is not configured");
    const user = (req as AuthedRequest).user;
    let customerId = user.stripeCustomerId;
    if (!customerId) {
      const customer = await stripe.customers.create({
        email: user.email,
        name: user.name,
        metadata: { userId: user.id },
      });
      customerId = customer.id;
      await prisma.user.update({ where: { id: user.id }, data: { stripeCustomerId: customerId } });
    }
    const bankMethod = stripeBankMethodForCountry(user.country);
    const session = await stripe.checkout.sessions.create({
      mode: "setup",
      customer: customerId,
      payment_method_types: [bankMethod === "card" ? "card" : bankMethod],
      payment_method_options:
        bankMethod === "us_bank_account"
          ? { us_bank_account: { financial_connections: { permissions: ["payment_method"] } } }
          : undefined,
      success_url: `${env.appUrl}/wallet?setup=success`,
      cancel_url: `${env.appUrl}/wallet?setup=cancel`,
      metadata: { userId: user.id, purpose: "bank_link" },
    });
    res.json({ url: session.url });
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
    await releaseHeldPaymentsForWorker(user.id);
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
    await releaseHeldPaymentsForWorker(user.id);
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
      if (active) await releaseHeldPaymentsForWorker(user.id);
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

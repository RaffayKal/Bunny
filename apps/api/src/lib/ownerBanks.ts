import { bankRailForCountry, currencyForCountry } from "@bunny/shared";
import { prisma, runDbBatch } from "../db.js";
import { env, stripeEnabled } from "../env.js";
import { HttpError } from "./http.js";
import { demoBankToken, receiptNumber } from "./ids.js";
import { getHoldPayoutsInVaultSetting, SETTING_KEYS, writeSetting } from "./settings.js";
import { getStripe } from "./stripe.js";

export function serializeOwnerBank(account: {
  id: string;
  bankName: string;
  holderName: string;
  country: string;
  currency: string;
  rail: string;
  accountType: string;
  last4: string;
  isPrimary: boolean;
  createdAt: Date;
}) {
  return {
    id: account.id,
    bankName: account.bankName,
    holderName: account.holderName,
    country: account.country,
    currency: account.currency,
    rail: account.rail,
    accountType: account.accountType,
    last4: account.last4,
    isPrimary: account.isPrimary,
    createdAt: account.createdAt.toISOString(),
  };
}

export function serializeOwnerPayout(payout: {
  id: string;
  amount: number;
  currency: string;
  status: string;
  source: string;
  receiptNumber: string;
  bankName: string;
  holderName: string;
  last4: string;
  createdAt: Date;
  paidAt: Date | null;
}) {
  return {
    id: payout.id,
    amount: payout.amount,
    currency: payout.currency,
    status: payout.status,
    source: payout.source,
    receiptNumber: payout.receiptNumber,
    bankName: payout.bankName,
    holderName: payout.holderName,
    last4: payout.last4,
    createdAt: payout.createdAt.toISOString(),
    paidAt: payout.paidAt?.toISOString() ?? null,
  };
}

export async function membershipRevenueBalance() {
  const [revenue, paidOut] = await Promise.all([
    prisma.membershipPayment.aggregate({ where: { status: "approved" }, _sum: { amount: true } }),
    prisma.ownerPayout.aggregate({ where: { status: { in: ["paid", "pending"] } }, _sum: { amount: true } }),
  ]);
  const totalRevenue = revenue._sum.amount || 0;
  const totalPaidOut = paidOut._sum.amount || 0;
  return {
    totalRevenue,
    totalPaidOut,
    availableBalance: Math.max(0, Number((totalRevenue - totalPaidOut).toFixed(2))),
  };
}

export async function hasPrimaryOwnerBank() {
  return Boolean(await prisma.ownerBankAccount.findFirst({ where: { isPrimary: true } }));
}

export async function getEffectiveHoldPayoutsInVault() {
  if (!(await hasPrimaryOwnerBank())) return true;
  return getHoldPayoutsInVaultSetting();
}

export async function vaultSummary() {
  const [balance, holdPayoutsInVault, hasPrimaryBank, storedHold] = await Promise.all([
    membershipRevenueBalance(),
    getEffectiveHoldPayoutsInVault(),
    hasPrimaryOwnerBank(),
    getHoldPayoutsInVaultSetting(),
  ]);
  return {
    heldInVault: balance.availableBalance,
    totalCollected: balance.totalRevenue,
    totalWithdrawnToBank: balance.totalPaidOut,
    holdPayoutsInVault,
    holdLocked: !hasPrimaryBank,
    storedHoldPayoutsInVault: storedHold,
    hasPrimaryBank,
  };
}

export async function vaultLedger() {
  const [payments, payouts] = await Promise.all([
    prisma.membershipPayment.findMany({
      where: { status: "approved" },
      include: { user: true },
      orderBy: { createdAt: "asc" },
    }),
    prisma.ownerPayout.findMany({ orderBy: { createdAt: "asc" } }),
  ]);
  return [
    ...payments.map((payment) => ({
      id: `deposit-${payment.id}`,
      type: "deposit" as const,
      direction: "in" as const,
      userName: payment.user.name,
      userEmail: payment.user.email,
      amount: payment.amount,
      currency: payment.currency,
      receiptNumber: payment.receiptNumber || payment.referenceCode,
      bankName: "",
      last4: "",
      status: payment.status,
      createdAt: (payment.paidAt || payment.createdAt).toISOString(),
    })),
    ...payouts.map((payout) => ({
      id: `withdrawal-${payout.id}`,
      type: "withdrawal" as const,
      direction: "out" as const,
      userName: payout.holderName || "Bunny owner",
      userEmail: "",
      amount: payout.amount,
      currency: payout.currency,
      receiptNumber: payout.receiptNumber,
      bankName: payout.bankName,
      last4: payout.last4,
      status: payout.status,
      createdAt: payout.createdAt.toISOString(),
    })),
  ].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export async function syncStripePayoutSchedule(hold: boolean) {
  const stripe = getStripe();
  if (!stripe) return;
  try {
    await stripe.balanceSettings.update({
      payments: { payouts: { schedule: { interval: hold ? "manual" : "daily" } } },
    });
  } catch {
    // Platform payout timing can also be managed in the Stripe Dashboard.
  }
}

export async function setHoldPayoutsInVault(hold: boolean) {
  const hasPrimaryBank = await hasPrimaryOwnerBank();
  if (!hold && !hasPrimaryBank) {
    throw new HttpError(400, "Hold payouts in vault stays on until a primary bank account is connected");
  }
  await writeSetting(SETTING_KEYS.holdPayoutsInVault, hold ? "true" : "false");
  await syncStripePayoutSchedule(hold || !hasPrimaryBank);
  if (!hold && hasPrimaryBank) {
    const balance = await membershipRevenueBalance();
    if (balance.availableBalance > 0) {
      await transferMembershipRevenueToPrimary();
    }
  }
  return listOwnerPayoutState();
}

export async function creditPaidMembershipToVault(amount: number) {
  if (await getEffectiveHoldPayoutsInVault()) return null;
  if (!(await hasPrimaryOwnerBank())) return null;
  try {
    return await transferMembershipRevenueToPrimary(amount);
  } catch {
    return null;
  }
}

export async function listOwnerPayoutState() {
  const [banks, payouts, balance, vault, ledger] = await Promise.all([
    prisma.ownerBankAccount.findMany({ orderBy: [{ isPrimary: "desc" }, { createdAt: "desc" }] }),
    prisma.ownerPayout.findMany({ orderBy: { createdAt: "desc" }, take: 50 }),
    membershipRevenueBalance(),
    vaultSummary(),
    vaultLedger(),
  ]);
  return {
    banks: banks.map(serializeOwnerBank),
    payouts: {
      ...balance,
      history: payouts.map(serializeOwnerPayout),
    },
    vault: {
      ...vault,
      ledger,
    },
    stripeEnabled: stripeEnabled(),
    demoEnabled: !stripeEnabled() || env.demoMembership,
    stripeDashboardUrl: stripeEnabled()
      ? env.stripeSecretKey.startsWith("sk_test")
        ? "https://dashboard.stripe.com/test/settings/payouts"
        : "https://dashboard.stripe.com/settings/payouts"
      : null,
  };
}

export async function addDemoOwnerBank(input: {
  bankName: string;
  holderName: string;
  country?: string;
  currency?: string;
  accountType?: string;
  last4: string;
  rail?: string;
}) {
  if (stripeEnabled() && !env.demoMembership) {
    throw new HttpError(403, "Demo owner bank accounts are disabled while Stripe is live");
  }
  const country = (input.country || "US").toUpperCase();
  const count = await prisma.ownerBankAccount.count();
  const account = await prisma.ownerBankAccount.create({
    data: {
      bankName: input.bankName.trim(),
      holderName: input.holderName.trim(),
      country,
      currency: (input.currency || currencyForCountry(country)).toUpperCase(),
      rail: input.rail || bankRailForCountry(country),
      accountType: input.accountType || "checking",
      last4: input.last4,
      bankToken: demoBankToken(),
      isPrimary: count === 0,
    },
  });
  return serializeOwnerBank(account);
}

export async function setPrimaryOwnerBank(id: string) {
  const account = await prisma.ownerBankAccount.findUnique({ where: { id } });
  if (!account) throw new HttpError(404, "Owner bank account not found");
  await runDbBatch([
    prisma.ownerBankAccount.updateMany({ data: { isPrimary: false } }),
    prisma.ownerBankAccount.update({ where: { id }, data: { isPrimary: true } }),
  ]);
  return serializeOwnerBank(await prisma.ownerBankAccount.findUniqueOrThrow({ where: { id } }));
}

export async function removeOwnerBank(id: string) {
  const account = await prisma.ownerBankAccount.findUnique({ where: { id } });
  if (!account) throw new HttpError(404, "Owner bank account not found");
  await prisma.ownerBankAccount.delete({ where: { id } });
  if (account.isPrimary) {
    const next = await prisma.ownerBankAccount.findFirst({ orderBy: { createdAt: "asc" } });
    if (next) await prisma.ownerBankAccount.update({ where: { id: next.id }, data: { isPrimary: true } });
  }
  if (!(await hasPrimaryOwnerBank())) {
    await writeSetting(SETTING_KEYS.holdPayoutsInVault, "true");
    await syncStripePayoutSchedule(true);
  }
}

export function stripePayoutDashboardUrl() {
  if (!stripeEnabled()) throw new HttpError(400, "Stripe is not configured");
  return env.stripeSecretKey.startsWith("sk_test")
    ? "https://dashboard.stripe.com/test/settings/payouts"
    : "https://dashboard.stripe.com/settings/payouts";
}

export async function refreshStripeOwnerBanks() {
  const stripe = getStripe();
  if (!stripe) throw new HttpError(400, "Stripe is not configured");
  const account = await stripe.accounts.retrieve();
  const external = await stripe.accounts.listExternalAccounts(account.id, { object: "bank_account", limit: 20 });
  for (const item of external.data) {
    const bank = item as {
      id: string;
      bank_name?: string | null;
      last4?: string | null;
      country?: string | null;
      currency?: string | null;
      account_holder_name?: string | null;
      account_type?: string | null;
    };
    if (!bank.last4) continue;
    const existing = await prisma.ownerBankAccount.findFirst({ where: { stripeBankAccountId: bank.id } });
    const country = (bank.country || "US").toUpperCase();
    const data = {
      bankName: bank.bank_name || "Stripe bank account",
      holderName: bank.account_holder_name || "Bunny owner",
      country,
      currency: (bank.currency || currencyForCountry(country)).toUpperCase(),
      rail: bankRailForCountry(country),
      accountType: bank.account_type || "checking",
      last4: bank.last4,
      bankToken: bank.id,
      stripeBankAccountId: bank.id,
    };
    if (existing) {
      await prisma.ownerBankAccount.update({ where: { id: existing.id }, data });
    } else {
      const count = await prisma.ownerBankAccount.count();
      await prisma.ownerBankAccount.create({ data: { ...data, isPrimary: count === 0 } });
    }
  }
  return listOwnerPayoutState();
}

export async function transferMembershipRevenueToPrimary(amount?: number) {
  const primary = await prisma.ownerBankAccount.findFirst({ where: { isPrimary: true } });
  if (!primary) throw new HttpError(400, "Link a primary owner bank account before transferring membership revenue");
  const balance = await membershipRevenueBalance();
  const payoutAmount = amount ?? balance.availableBalance;
  if (!(payoutAmount > 0)) throw new HttpError(400, "No membership revenue is available to transfer");
  if (payoutAmount - balance.availableBalance > 0.001) {
    throw new HttpError(400, "Transfer amount exceeds the available membership revenue balance");
  }

  let stripePayoutId: string | undefined;
  let source = "demo";
  const stripe = getStripe();
  if (stripe) {
    source = "stripe";
    const payout = await stripe.payouts.create({
      amount: Math.round(payoutAmount * 100),
      currency: "usd",
      destination: primary.stripeBankAccountId || undefined,
      metadata: { purpose: "bunny_membership_revenue", bankAccountId: primary.id },
    });
    stripePayoutId = payout.id;
  }

  const payout = await prisma.ownerPayout.create({
    data: {
      bankAccountId: primary.id,
      amount: payoutAmount,
      currency: "USD",
      status: "paid",
      source,
      stripePayoutId,
      receiptNumber: receiptNumber(),
      bankName: primary.bankName,
      holderName: primary.holderName,
      last4: primary.last4,
      paidAt: new Date(),
    },
  });
  return serializeOwnerPayout(payout);
}

import { MEMBERSHIP_DAYS, formatMembershipPrice } from "@bunny/shared";
import { prisma } from "../db.js";
import { randomCode, receiptNumber } from "./ids.js";
import { creditPaidMembershipToVault } from "./ownerBanks.js";
import { getMembershipPriceCents, getMembershipPriceMajor } from "./settings.js";

export function membershipExpiry(from = new Date(), periodEnd?: Date | null) {
  if (periodEnd && periodEnd.getTime() > Date.now()) return periodEnd;
  const expires = new Date(from);
  expires.setDate(expires.getDate() + MEMBERSHIP_DAYS);
  return expires;
}

export function subscriptionPeriodEnd(
  subscription:
    | {
        current_period_end?: number;
        items?: { data?: Array<{ current_period_end?: number }> };
      }
    | null
    | undefined,
) {
  const itemEnd = subscription?.items?.data?.[0]?.current_period_end;
  if (itemEnd) return new Date(itemEnd * 1000);
  if (subscription?.current_period_end) return new Date(subscription.current_period_end * 1000);
  return null;
}

export function checkoutSessionIsPaid(session: { payment_status?: string | null }) {
  return session.payment_status === "paid" || session.payment_status === "no_payment_required";
}

export async function activatePaidMembership(opts: {
  userId: string;
  source: string;
  expiresAt?: Date | null;
  stripeCustomerId?: string | null;
  stripeSubscriptionId?: string | null;
  methodLabel?: string;
  stripeSessionId?: string | null;
  stripeInvoiceId?: string | null;
  recordPayment?: boolean;
  note?: string;
}) {
  const expires = membershipExpiry(new Date(), opts.expiresAt);
  const user = await prisma.user.update({
    where: { id: opts.userId },
    data: {
      membershipStatus: "active",
      membershipExpiresAt: expires,
      membershipSource: opts.source,
      stripeCustomerId: opts.stripeCustomerId || undefined,
      stripeSubscriptionId: opts.stripeSubscriptionId || undefined,
    },
  });

  if (opts.recordPayment === false) {
    return { user, payment: null, expiresAt: expires };
  }

  const existing =
    (opts.stripeSessionId
      ? await prisma.membershipPayment.findFirst({
          where: { stripeSessionId: opts.stripeSessionId },
        })
      : null) ||
    (opts.stripeInvoiceId
      ? await prisma.membershipPayment.findFirst({
          where: { stripeInvoiceId: opts.stripeInvoiceId },
        })
      : null);

  if (existing) {
    if (opts.stripeInvoiceId && !existing.stripeInvoiceId) {
      const updated = await prisma.membershipPayment.update({
        where: { id: existing.id },
        data: { stripeInvoiceId: opts.stripeInvoiceId },
      });
      return { user, payment: updated, expiresAt: expires };
    }
    return { user, payment: existing, expiresAt: expires };
  }

  if (opts.stripeInvoiceId && opts.source === "stripe") {
    const recentCheckout = await prisma.membershipPayment.findFirst({
      where: {
        userId: opts.userId,
        source: "stripe",
        status: "approved",
        stripeSessionId: { not: null },
        stripeInvoiceId: null,
      },
      orderBy: { createdAt: "desc" },
    });
    if (recentCheckout) {
      const updated = await prisma.membershipPayment.update({
        where: { id: recentCheckout.id },
        data: { stripeInvoiceId: opts.stripeInvoiceId },
      });
      return { user, payment: updated, expiresAt: expires };
    }
  }

  if (opts.stripeSessionId && opts.source === "stripe") {
    const recentInvoice = await prisma.membershipPayment.findFirst({
      where: {
        userId: opts.userId,
        source: "stripe",
        status: "approved",
        stripeInvoiceId: { not: null },
        stripeSessionId: null,
      },
      orderBy: { createdAt: "desc" },
    });
    if (recentInvoice) {
      const updated = await prisma.membershipPayment.update({
        where: { id: recentInvoice.id },
        data: { stripeSessionId: opts.stripeSessionId },
      });
      return { user, payment: updated, expiresAt: expires };
    }
  }

  const payment = await prisma.membershipPayment.create({
    data: {
      userId: opts.userId,
      referenceCode: randomCode("BN"),
      status: "approved",
      source: opts.source,
      amount: await getMembershipPriceMajor(),
      currency: "USD",
      methodLabel: opts.methodLabel || opts.source,
      receiptNumber: receiptNumber(),
      stripeSessionId: opts.stripeSessionId || undefined,
      stripeInvoiceId: opts.stripeInvoiceId || undefined,
      note: opts.note || `Bunny ${formatMembershipPrice(await getMembershipPriceCents()).replace("/month", "")} USD membership`,
      submittedAt: new Date(),
      paidAt: new Date(),
      reviewedAt: new Date(),
    },
  });

  await creditPaidMembershipToVault(payment.amount);

  return { user, payment, expiresAt: expires };
}

export function serializeMembershipReceipt(payment: {
  id: string;
  referenceCode: string;
  source: string;
  amount: number;
  currency: string;
  methodLabel: string;
  receiptNumber: string | null;
  status: string;
  paidAt: Date | null;
}) {
  return {
    id: payment.id,
    referenceCode: payment.referenceCode,
    source: payment.source,
    amount: payment.amount,
    currency: payment.currency,
    methodLabel: payment.methodLabel,
    receiptNumber: payment.receiptNumber,
    status: payment.status,
    paidAt: payment.paidAt?.toISOString() ?? null,
  };
}

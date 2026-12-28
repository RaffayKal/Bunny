import type { User } from "@prisma/client";
import { stripeUnitAmount } from "@bunny/shared";
import { prisma } from "../db.js";
import { HttpError } from "./http.js";
import { receiptNumber } from "./ids.js";
import { getStripe } from "./stripe.js";
import { stripeChargeMethodOptions } from "./methods.js";
import { stripeEnabled } from "../env.js";

const ESCROW_STATUSES = new Set(["held", "held_in_escrow", "authorized", "pending"]);

function dollarsFromCents(amountCents: number) {
  return amountCents / 100;
}

function stripeAmountFromCents(amountCents: number, currency: string) {
  return stripeUnitAmount(dollarsFromCents(amountCents), currency);
}

export async function authorizeMarketplacePayment(opts: {
  orderId: string;
  listingId: string;
  buyer: User;
  seller: User;
  amountCents: number;
  currency?: string;
}) {
  if (opts.amountCents <= 0) {
    return prisma.marketplacePayment.create({
      data: {
        orderId: opts.orderId,
        listingId: opts.listingId,
        buyerId: opts.buyer.id,
        sellerId: opts.seller.id,
        amountCents: 0,
        currency: opts.currency || "USD",
        status: "held_in_escrow",
        receiptNumber: receiptNumber(),
      },
    });
  }

  const method = await prisma.savedPaymentMethod.findFirst({
    where: { userId: opts.buyer.id },
    orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
  });
  if (!method) {
    throw new HttpError(
      400,
      "Add a payment method in Wallet before buying with Bunny Protection",
      "PAYMENT_METHOD_REQUIRED",
    );
  }

  let stripePaymentIntentId: string | undefined;
  const stripe = getStripe();
  if (stripe && stripeEnabled() && !method.isDemo && opts.buyer.stripeCustomerId && method.stripePaymentMethodId) {
    const currency = (opts.currency || "USD").toLowerCase();
    const bankLike = method.type === "us_bank_account" || method.type === "bank_account";
    const intent = await stripe.paymentIntents.create(
      {
        amount: stripeAmountFromCents(opts.amountCents, opts.currency || "USD"),
        currency,
        customer: opts.buyer.stripeCustomerId,
        payment_method: method.stripePaymentMethodId,
        ...stripeChargeMethodOptions(method.type),
        capture_method: bankLike ? "automatic" : "manual",
        confirm: true,
        off_session: true,
        mandate_data: bankLike ? { customer_acceptance: { type: "offline" } } : undefined,
        metadata: {
          marketplaceOrderId: opts.orderId,
          listingId: opts.listingId,
          buyerId: opts.buyer.id,
          sellerId: opts.seller.id,
        },
      },
      { idempotencyKey: `marketplace-intent-${opts.orderId}` },
    );
    stripePaymentIntentId = intent.id;
  }

  return prisma.marketplacePayment.create({
    data: {
      orderId: opts.orderId,
      listingId: opts.listingId,
      buyerId: opts.buyer.id,
      sellerId: opts.seller.id,
      amountCents: opts.amountCents,
      currency: opts.currency || "USD",
      status: "held_in_escrow",
      receiptNumber: receiptNumber(),
      stripePaymentIntentId,
    },
  });
}

export async function freezeMarketplacePayment(orderId: string) {
  const payment = await prisma.marketplacePayment.findUnique({ where: { orderId } });
  if (!payment) throw new HttpError(404, "No payment found for this order");
  if (payment.status === "released" || payment.status === "refunded" || payment.status === "partially_refunded") {
    throw new HttpError(400, "This payment can no longer be frozen");
  }
  return prisma.marketplacePayment.update({
    where: { id: payment.id },
    data: { status: "disputed" },
  });
}

export async function releaseMarketplacePayment(
  orderId: string,
  opts?: { allowDisputed?: boolean; amountCents?: number },
) {
  const payment = await prisma.marketplacePayment.findUnique({
    where: { orderId },
    include: { seller: true, order: true },
  });
  if (!payment) throw new HttpError(404, "No payment found for this order");
  if (payment.status === "released") return payment;
  if (payment.status === "refunded") throw new HttpError(400, "This payment was refunded");
  if (payment.status === "disputed" && !opts?.allowDisputed) {
    throw new HttpError(400, "This payment is frozen while a dispute is open");
  }
  if (!ESCROW_STATUSES.has(payment.status) && payment.status !== "disputed" && payment.status !== "partially_refunded") {
    throw new HttpError(400, "This Protected Payment is not held until you approve");
  }
  if (payment.order.status === "disputed" && !opts?.allowDisputed) {
    throw new HttpError(400, "This payment is frozen while a dispute is open");
  }

  const payoutAmountCents = opts?.amountCents ?? payment.amountCents - payment.refundedAmountCents;

  if (payment.seller.payoutHold) {
    throw new HttpError(409, "Payouts are on hold for this seller", "PAYOUT_HOLD");
  }
  if (payoutAmountCents > 0 && payment.seller.payoutAccountStatus !== "active") {
    return prisma.marketplacePayment.update({
      where: { id: payment.id },
      data: { status: "held" },
    });
  }

  let stripeTransferId = payment.stripeTransferId || undefined;
  const stripe = getStripe();
  if (stripe && payment.stripePaymentIntentId) {
    const intent = await stripe.paymentIntents.retrieve(payment.stripePaymentIntentId);
    if (intent.status === "requires_capture") {
      await stripe.paymentIntents.capture(payment.stripePaymentIntentId, undefined, {
        idempotencyKey: `marketplace-capture-${payment.id}`,
      });
    }
    if (payment.seller.stripeConnectAccountId && payoutAmountCents > 0 && !stripeTransferId) {
      const transfer = await stripe.transfers.create(
        {
          amount: stripeAmountFromCents(payoutAmountCents, payment.currency),
          currency: payment.currency.toLowerCase(),
          destination: payment.seller.stripeConnectAccountId,
          metadata: { marketplaceOrderId: orderId, paymentId: payment.id },
        },
        { idempotencyKey: `marketplace-transfer-${payment.id}` },
      );
      stripeTransferId = transfer.id;
    }
  }

  return prisma.marketplacePayment.update({
    where: { id: payment.id },
    data: {
      status: payment.refundedAmountCents > 0 ? "partially_refunded" : "released",
      releasedAt: new Date(),
      stripeTransferId,
    },
  });
}

export async function releaseHeldMarketplacePaymentsForSeller(sellerId: string) {
  const held = await prisma.marketplacePayment.findMany({
    where: {
      sellerId,
      status: { in: ["held", "held_in_escrow", "partially_refunded"] },
      order: { status: "completed" },
    },
  });
  for (const payment of held) {
    await releaseMarketplacePayment(payment.orderId);
  }
}

export async function refundMarketplacePayment(orderId: string, amountCents?: number) {
  const payment = await prisma.marketplacePayment.findUnique({ where: { orderId } });
  if (!payment) return null;
  if (payment.status === "released") throw new HttpError(400, "Released payments cannot be refunded here");
  const refundAmountCents = amountCents ?? payment.amountCents - payment.refundedAmountCents;
  if (refundAmountCents <= 0) throw new HttpError(400, "Nothing left to refund");
  const stripe = getStripe();
  if (stripe && payment.stripePaymentIntentId) {
    const intent = await stripe.paymentIntents.retrieve(payment.stripePaymentIntentId);
    if (intent.status === "requires_capture" || intent.status === "requires_confirmation") {
      if (refundAmountCents >= payment.amountCents - payment.refundedAmountCents) {
        await stripe.paymentIntents.cancel(payment.stripePaymentIntentId, undefined, {
          idempotencyKey: `marketplace-cancel-${payment.id}`,
        });
      }
    } else if (intent.status === "succeeded") {
      await stripe.refunds.create(
        {
          payment_intent: payment.stripePaymentIntentId,
          amount: stripeAmountFromCents(refundAmountCents, payment.currency),
        },
        { idempotencyKey: `marketplace-refund-${payment.id}-${payment.refundedAmountCents + refundAmountCents}` },
      );
    }
  }
  const nextRefunded = payment.refundedAmountCents + refundAmountCents;
  const full = nextRefunded >= payment.amountCents;
  return prisma.marketplacePayment.update({
    where: { id: payment.id },
    data: {
      refundedAmountCents: nextRefunded,
      status: full ? "refunded" : "partially_refunded",
      refundedAt: new Date(),
    },
  });
}

export function serializeMarketplacePayment(payment: {
  id: string;
  orderId: string;
  listingId: string;
  amountCents: number;
  currency: string;
  status: string;
  createdAt: Date;
  releasedAt: Date | null;
  refundedAt: Date | null;
  receiptNumber: string;
  refundedAmountCents?: number;
}) {
  return {
    id: payment.id,
    orderId: payment.orderId,
    listingId: payment.listingId,
    amountCents: payment.amountCents,
    amount: dollarsFromCents(payment.amountCents),
    currency: payment.currency,
    status: payment.status,
    createdAt: payment.createdAt.toISOString(),
    releasedAt: payment.releasedAt?.toISOString() ?? null,
    refundedAt: payment.refundedAt?.toISOString() ?? null,
    receiptNumber: payment.receiptNumber,
    refundedAmountCents: payment.refundedAmountCents ?? 0,
    bunnyFeeCents: 0,
  };
}

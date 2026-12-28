import type { User } from "@prisma/client";
import { stripeUnitAmount } from "@bunny/shared";
import { prisma } from "../db.js";
import { HttpError } from "./http.js";
import { receiptNumber } from "./ids.js";
import { getStripe } from "./stripe.js";
import { stripeChargeMethodOptions } from "./methods.js";
import { stripeEnabled } from "../env.js";

function stripeAmount(amount: number, currency: string) {
  return stripeUnitAmount(amount, currency);
}

const ESCROW_STATUSES = new Set(["held", "held_in_escrow", "authorized"]);

export async function authorizeJobPayment(opts: {
  jobId: string;
  hirer: User;
  worker: User;
  amount: number;
  currency?: string;
}) {
  const method = await prisma.savedPaymentMethod.findFirst({
    where: { userId: opts.hirer.id },
    orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
  });
  if (!method) {
    throw new HttpError(
      400,
      "Add a payment method in Wallet before booking a helper",
      "PAYMENT_METHOD_REQUIRED",
    );
  }

  let stripePaymentIntentId: string | undefined;
  const stripe = getStripe();
  if (stripe && stripeEnabled() && !method.isDemo && opts.hirer.stripeCustomerId && method.stripePaymentMethodId) {
    const currency = (opts.currency || "USD").toLowerCase();
    const bankLike = method.type === "us_bank_account" || method.type === "bank_account";
    const intent = await stripe.paymentIntents.create({
      amount: stripeAmount(opts.amount, opts.currency || "USD"),
      currency,
      customer: opts.hirer.stripeCustomerId,
      payment_method: method.stripePaymentMethodId,
      ...stripeChargeMethodOptions(method.type),
      capture_method: bankLike ? "automatic" : "manual",
      confirm: true,
      off_session: true,
      mandate_data: bankLike ? { customer_acceptance: { type: "offline" } } : undefined,
      metadata: { jobId: opts.jobId, hirerId: opts.hirer.id, workerId: opts.worker.id },
    });
    stripePaymentIntentId = intent.id;
  }

  return prisma.jobPayment.create({
    data: {
      jobId: opts.jobId,
      hirerId: opts.hirer.id,
      workerId: opts.worker.id,
      amount: opts.amount,
      currency: opts.currency || "USD",
      status: "held_in_escrow",
      receiptNumber: receiptNumber(),
      stripePaymentIntentId,
    },
  });
}

export async function freezeJobPayment(jobId: string) {
  const payment = await prisma.jobPayment.findUnique({ where: { jobId } });
  if (!payment) throw new HttpError(404, "No payment found for this job");
  if (payment.status === "released" || payment.status === "refunded" || payment.status === "partially_refunded") {
    throw new HttpError(400, "This payment can no longer be frozen");
  }
  return prisma.jobPayment.update({
    where: { id: payment.id },
    data: { status: "disputed" },
  });
}

export async function releaseJobPayment(jobId: string, opts?: { allowDisputed?: boolean; amount?: number }) {
  const payment = await prisma.jobPayment.findUnique({
    where: { jobId },
    include: { worker: true },
  });
  if (!payment) throw new HttpError(404, "No payment found for this job");
  if (payment.status === "released") return payment;
  if (payment.status === "refunded") throw new HttpError(400, "This payment was refunded");
  if (payment.status === "disputed" && !opts?.allowDisputed) {
    throw new HttpError(400, "This payment is frozen while a dispute is open");
  }
  if (!ESCROW_STATUSES.has(payment.status) && payment.status !== "disputed" && payment.status !== "partially_refunded") {
    throw new HttpError(400, "This Protected Payment is not held until you approve");
  }

  const payoutAmount = opts?.amount ?? payment.amount - payment.refundedAmount;

  if (payment.worker.payoutHold) {
    throw new HttpError(409, "Payouts are on hold for this worker", "PAYOUT_HOLD");
  }
  if (payment.worker.payoutAccountStatus !== "active") {
    return prisma.jobPayment.update({
      where: { id: payment.id },
      data: { status: payment.status === "disputed" ? "held_in_escrow" : payment.status },
    });
  }

  let stripeTransferId: string | undefined;
  const stripe = getStripe();
  if (stripe && payment.stripePaymentIntentId) {
    const intent = await stripe.paymentIntents.retrieve(payment.stripePaymentIntentId);
    if (intent.status === "requires_capture") {
      await stripe.paymentIntents.capture(payment.stripePaymentIntentId);
    }
    if (payment.worker.stripeConnectAccountId && payoutAmount > 0) {
      const transfer = await stripe.transfers.create({
        amount: stripeAmount(payoutAmount, payment.currency),
        currency: payment.currency.toLowerCase(),
        destination: payment.worker.stripeConnectAccountId,
        metadata: { jobId, paymentId: payment.id },
      });
      stripeTransferId = transfer.id;
    }
  }

  return prisma.jobPayment.update({
    where: { id: payment.id },
    data: {
      status: payment.refundedAmount > 0 ? "partially_refunded" : "released",
      releasedAt: new Date(),
      stripeTransferId,
    },
  });
}

export async function releaseHeldPaymentsForWorker(workerId: string) {
  const held = await prisma.jobPayment.findMany({
    where: {
      workerId,
      status: { in: ["held", "held_in_escrow", "partially_refunded"] },
      job: { status: "completed" },
    },
  });
  for (const payment of held) {
    await releaseJobPayment(payment.jobId);
  }
}

export async function refundJobPayment(jobId: string, amount?: number) {
  const payment = await prisma.jobPayment.findUnique({ where: { jobId } });
  if (!payment) return null;
  if (payment.status === "released") throw new HttpError(400, "Released payments cannot be refunded here");
  const refundAmount = amount ?? payment.amount - payment.refundedAmount;
  if (refundAmount <= 0) throw new HttpError(400, "Nothing left to refund");
  const stripe = getStripe();
  if (stripe && payment.stripePaymentIntentId) {
    const intent = await stripe.paymentIntents.retrieve(payment.stripePaymentIntentId);
    if (intent.status === "requires_capture" || intent.status === "requires_confirmation") {
      if (refundAmount >= payment.amount - payment.refundedAmount) {
        await stripe.paymentIntents.cancel(payment.stripePaymentIntentId);
      }
    } else if (intent.status === "succeeded") {
      await stripe.refunds.create({
        payment_intent: payment.stripePaymentIntentId,
        amount: stripeAmount(refundAmount, payment.currency),
      });
    }
  }
  const nextRefunded = payment.refundedAmount + refundAmount;
  const full = nextRefunded >= payment.amount - 0.001;
  return prisma.jobPayment.update({
    where: { id: payment.id },
    data: {
      refundedAmount: nextRefunded,
      status: full ? "refunded" : "partially_refunded",
      refundedAt: new Date(),
    },
  });
}

export function serializeJobPayment(payment: {
  id: string;
  jobId: string;
  amount: number;
  currency: string;
  status: string;
  createdAt: Date;
  releasedAt: Date | null;
  refundedAt: Date | null;
  receiptNumber: string;
  refundedAmount?: number;
  job: { title: string };
  hirer: { name: string };
  worker: { name: string };
}) {
  return {
    id: payment.id,
    jobId: payment.jobId,
    jobTitle: payment.job.title,
    amount: payment.amount,
    currency: payment.currency,
    status: payment.status === "held" ? "held_in_escrow" : payment.status,
    createdAt: payment.createdAt.toISOString(),
    releasedAt: payment.releasedAt?.toISOString() ?? null,
    refundedAt: payment.refundedAt?.toISOString() ?? null,
    hirerName: payment.hirer.name,
    workerName: payment.worker.name,
    receiptNumber: payment.receiptNumber,
    refundedAmount: payment.refundedAmount ?? 0,
  };
}

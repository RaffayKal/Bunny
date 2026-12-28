import type { User } from "@prisma/client";
import { prisma } from "../db.js";
import { writeAuditLog } from "./audit.js";
import { HttpError } from "./http.js";
import { generateCheckInPin } from "./jobs.js";
import { generateHandoffPin } from "./marketplaceSafety.js";
import { freezeJobPayment, refundJobPayment, releaseJobPayment } from "./payments.js";
import { freezeMarketplacePayment, refundMarketplacePayment, releaseMarketplacePayment } from "./marketplacePayments.js";
import { getStripe, stripeErrorMessage } from "./stripe.js";
import { checkrEnabled, env, stripeEnabled } from "../env.js";
import { unsuspendUser } from "./adminControl.js";
import { sendOwnerBroadcast } from "./broadcast.js";

function reasonOrThrow(reason: string | undefined) {
  const value = reason?.trim() || "";
  if (value.length < 3) throw new HttpError(400, "Enter a reason");
  return value;
}

export async function listHandoffs() {
  const [jobs, orders, meetups] = await Promise.all([
    prisma.job.findMany({
      where: { hiredHelperId: { not: null }, status: { in: ["hired", "in_progress", "awaiting_signoff", "disputed"] } },
      include: { poster: true, hiredHelper: true, payment: true },
      orderBy: { updatedAt: "desc" },
      take: 80,
    }),
    prisma.marketplaceOrder.findMany({
      where: { status: { in: ["funded", "handed_off", "awaiting_signoff", "disputed"] } },
      include: { listing: true, buyer: true, seller: true, payment: true },
      orderBy: { updatedAt: "desc" },
      take: 80,
    }),
    prisma.marketplaceMeetup.findMany({
      where: { status: "reserved" },
      include: { listing: true, buyer: true, seller: true },
      take: 40,
    }),
  ]);
  return {
    jobs: jobs.map((job) => ({
      id: job.id,
      title: job.title,
      status: job.status,
      pin: job.checkInPin,
      checkedInAt: job.checkedInAt?.toISOString() ?? null,
      paymentStatus: job.payment?.status || "",
      hirer: job.poster.name,
      helper: job.hiredHelper?.name || "",
    })),
    orders: orders.map((order) => ({
      id: order.id,
      title: order.listing.title,
      status: order.status,
      pin: order.handoffPin,
      paymentStatus: order.payment?.status || "",
      buyer: order.buyer.name,
      seller: order.seller.name,
    })),
    meetups: meetups.map((meetup) => ({
      id: meetup.id,
      title: meetup.listing.title,
      pin: meetup.handoffPin,
      status: meetup.status,
    })),
  };
}

export async function resetJobPin(admin: User, jobId: string, reason: string) {
  const details = reasonOrThrow(reason);
  const job = await prisma.job.findUnique({ where: { id: jobId } });
  if (!job) throw new HttpError(404, "Booking not found");
  const pin = generateCheckInPin();
  await prisma.job.update({ where: { id: jobId }, data: { checkInPin: pin, checkedInAt: null } });
  await writeAuditLog({ actorId: admin.id, action: "reset_job_pin", targetType: "booking", targetId: jobId, details });
  return { pin };
}

export async function confirmJobHandoff(admin: User, jobId: string, reason: string) {
  const details = reasonOrThrow(reason);
  const job = await prisma.job.findUnique({ where: { id: jobId } });
  if (!job) throw new HttpError(404, "Booking not found");
  if (!["hired", "in_progress"].includes(job.status)) {
    throw new HttpError(409, "Only hired or in-progress bookings can be confirmed");
  }
  await prisma.job.update({ where: { id: jobId }, data: { checkedInAt: new Date(), status: "in_progress" } });
  await writeAuditLog({ actorId: admin.id, action: "confirm_job_handoff", targetType: "booking", targetId: jobId, details });
  return { ok: true };
}

export async function voidJobHandoff(admin: User, jobId: string, reason: string) {
  const details = reasonOrThrow(reason);
  const job = await prisma.job.findUnique({ where: { id: jobId } });
  if (!job) throw new HttpError(404, "Booking not found");
  if (job.status === "disputed") throw new HttpError(409, "Disputed bookings cannot be voided from handoff");
  await prisma.job.update({ where: { id: jobId }, data: { checkedInAt: null, status: "hired" } });
  await writeAuditLog({ actorId: admin.id, action: "void_job_handoff", targetType: "booking", targetId: jobId, details });
  return { ok: true };
}

export async function holdOrReleaseJobEscrow(admin: User, jobId: string, action: "hold" | "release" | "refund", reason: string) {
  const details = reasonOrThrow(reason);
  if (action === "hold") await freezeJobPayment(jobId);
  if (action === "release") await releaseJobPayment(jobId, { allowDisputed: true });
  if (action === "refund") await refundJobPayment(jobId);
  await writeAuditLog({ actorId: admin.id, action: `escrow_${action}`, targetType: "booking", targetId: jobId, details });
  return { ok: true };
}

export async function resetOrderPin(admin: User, orderId: string, reason: string) {
  const details = reasonOrThrow(reason);
  const pin = generateHandoffPin();
  await prisma.marketplaceOrder.update({ where: { id: orderId }, data: { handoffPin: pin, handedOffAt: null, status: "funded" } });
  await writeAuditLog({ actorId: admin.id, action: "reset_order_pin", targetType: "marketplace_order", targetId: orderId, details });
  return { pin };
}

export async function confirmOrderHandoff(admin: User, orderId: string, reason: string) {
  const details = reasonOrThrow(reason);
  const order = await prisma.marketplaceOrder.findUnique({ where: { id: orderId } });
  if (!order) throw new HttpError(404, "Order not found");
  if (!["funded", "handed_off"].includes(order.status)) {
    throw new HttpError(409, "Only funded or handed-off orders can be confirmed");
  }
  await prisma.marketplaceOrder.update({ where: { id: orderId }, data: { handedOffAt: new Date(), status: "awaiting_signoff" } });
  await writeAuditLog({ actorId: admin.id, action: "confirm_order_handoff", targetType: "marketplace_order", targetId: orderId, details });
  return { ok: true };
}

export async function holdOrReleaseOrderEscrow(admin: User, orderId: string, action: "hold" | "release" | "refund", reason: string) {
  const details = reasonOrThrow(reason);
  if (action === "hold") await freezeMarketplacePayment(orderId);
  if (action === "release") await releaseMarketplacePayment(orderId, { allowDisputed: true });
  if (action === "refund") await refundMarketplacePayment(orderId);
  await writeAuditLog({ actorId: admin.id, action: `marketplace_escrow_${action}`, targetType: "marketplace_order", targetId: orderId, details });
  return { ok: true };
}

export async function listPayoutAccounts() {
  const users = await prisma.user.findMany({
    where: { OR: [{ offerServices: true }, { payoutAccountStatus: { not: "none" } }, { stripeConnectAccountId: { not: null } }] },
    orderBy: { updatedAt: "desc" },
    take: 80,
  });
  const stripe = getStripe();
  const rows = [];
  for (const user of users) {
    let requirements: string[] = [];
    let disabledReason = "";
    if (stripe && user.stripeConnectAccountId) {
      try {
        const account = await stripe.accounts.retrieve(user.stripeConnectAccountId);
        requirements = [...(account.requirements?.currently_due || []), ...(account.requirements?.past_due || [])];
        disabledReason = account.requirements?.disabled_reason || "";
      } catch {
        requirements = ["unavailable"];
      }
    }
    const payments = await prisma.jobPayment.findMany({
      where: { workerId: user.id },
      orderBy: { createdAt: "desc" },
      take: 12,
    });
    rows.push({
      id: user.id,
      name: user.name,
      email: user.email,
      payoutAccountStatus: user.payoutAccountStatus,
      payoutHold: user.payoutHold,
      payoutHoldReason: user.payoutHoldReason,
      connectLinked: Boolean(user.stripeConnectAccountId),
      requirements,
      disabledReason,
      ledger: payments.map((payment) => ({
        id: payment.id,
        amount: payment.amount,
        status: payment.status,
        createdAt: payment.createdAt.toISOString(),
      })),
    });
  }
  return { accounts: rows };
}

export async function setPayoutHold(admin: User, userId: string, hold: boolean, reason: string) {
  const details = hold ? reasonOrThrow(reason) : reason.trim() || "Payout hold released";
  const user = await prisma.user.update({
    where: { id: userId },
    data: { payoutHold: hold, payoutHoldReason: hold ? details : "" },
  });
  await writeAuditLog({ actorId: admin.id, action: hold ? "hold_payouts" : "release_payouts", targetType: "user", targetId: userId, details });
  return { user: { id: user.id, payoutHold: user.payoutHold } };
}

export async function listChargebacks() {
  const [jobDisputes, marketDisputes] = await Promise.all([
    prisma.dispute.findMany({ include: { job: true, hirer: true }, orderBy: { createdAt: "desc" }, take: 50 }),
    prisma.marketplaceDispute.findMany({ include: { order: { include: { listing: true } } }, orderBy: { createdAt: "desc" }, take: 50 }),
  ]);
  for (const dispute of jobDisputes.filter((item) => item.status === "open")) {
    const existing = await prisma.chargebackCase.findFirst({ where: { paymentKind: "job", paymentId: dispute.id } });
    if (!existing) {
      await prisma.chargebackCase.create({
        data: {
          paymentKind: "job",
          paymentId: dispute.id,
          deadlineAt: new Date(dispute.createdAt.getTime() + 7 * 24 * 60 * 60 * 1000),
        },
      });
    }
  }
  const refreshedCases = await prisma.chargebackCase.findMany({ orderBy: { createdAt: "desc" }, take: 50 });
  return {
    jobDisputes: jobDisputes.map((item) => ({
      id: item.id,
      title: item.job.title,
      status: item.status,
      reason: item.reason,
      createdAt: item.createdAt.toISOString(),
      slaDueAt: new Date(item.createdAt.getTime() + 48 * 60 * 60 * 1000).toISOString(),
    })),
    marketplaceDisputes: marketDisputes.map((item) => ({
      id: item.id,
      title: item.order.listing.title,
      status: item.status,
      createdAt: item.createdAt.toISOString(),
    })),
    chargebacks: refreshedCases,
  };
}

export async function submitChargebackEvidence(admin: User, caseId: string, evidence: string) {
  const row = await prisma.chargebackCase.findUnique({ where: { id: caseId } });
  if (!row) throw new HttpError(404, "Chargeback case not found");
  const stripe = getStripe();
  if (stripe && row.stripeDisputeId) {
    try {
      await stripe.disputes.update(row.stripeDisputeId, { evidence: { uncategorized_text: evidence } });
    } catch (error) {
      const message = stripeErrorMessage(error) || "Stripe dispute update failed";
      throw new HttpError(400, `Stripe rejected dispute evidence: ${message}`);
    }
  }
  const updated = await prisma.chargebackCase.update({
    where: { id: caseId },
    data: { evidence, status: "evidence_submitted" },
  });
  await writeAuditLog({ actorId: admin.id, action: "submit_chargeback_evidence", targetType: "chargeback", targetId: caseId, details: evidence.slice(0, 180) });
  return updated;
}

export async function financeReport(rangeDays = 30) {
  const since = new Date(Date.now() - rangeDays * 24 * 60 * 60 * 1000);
  const [membership, jobs, refunds, market, marketRefunds] = await Promise.all([
    prisma.membershipPayment.findMany({ where: { status: "approved", createdAt: { gte: since } }, select: { amount: true, currency: true } }),
    prisma.jobPayment.findMany({ where: { createdAt: { gte: since } }, select: { amount: true, currency: true } }),
    prisma.jobPayment.findMany({ where: { refundedAt: { gte: since } }, select: { refundedAmount: true, currency: true } }),
    prisma.marketplacePayment.findMany({ where: { createdAt: { gte: since } }, select: { amountCents: true, currency: true } }),
    prisma.marketplacePayment.findMany({ where: { refundedAt: { gte: since } }, select: { refundedAmountCents: true, currency: true } }),
  ]);
  const byCurrency: Record<string, { membershipRevenue: number; jobGmv: number; jobRefunds: number; marketplaceGmv: number; marketplaceRefunds: number }> = {};
  const bucket = (currency: string) => {
    const key = currency || "USD";
    byCurrency[key] ||= { membershipRevenue: 0, jobGmv: 0, jobRefunds: 0, marketplaceGmv: 0, marketplaceRefunds: 0 };
    return byCurrency[key]!;
  };
  for (const row of membership) bucket(row.currency).membershipRevenue += row.amount;
  for (const row of jobs) bucket(row.currency).jobGmv += row.amount;
  for (const row of refunds) bucket(row.currency).jobRefunds += row.refundedAmount;
  for (const row of market) bucket(row.currency).marketplaceGmv += row.amountCents / 100;
  for (const row of marketRefunds) bucket(row.currency).marketplaceRefunds += row.refundedAmountCents / 100;
  const usd = byCurrency.USD || { membershipRevenue: 0, jobGmv: 0, jobRefunds: 0, marketplaceGmv: 0, marketplaceRefunds: 0 };
  return {
    rangeDays,
    membershipRevenue: usd.membershipRevenue,
    membershipCount: membership.length,
    jobGmv: usd.jobGmv,
    jobRefunds: usd.jobRefunds,
    marketplaceGmv: usd.marketplaceGmv,
    marketplaceRefunds: usd.marketplaceRefunds,
    byCurrency,
    fees: 0,
    taxNote: "Stripe Tax is calculated at Checkout. Totals are grouped by currency; the headline figures are USD only.",
  };
}

export async function listMediaLibrary(userId?: string) {
  const [jobPhotos, listingPhotos, datingPhotos] = await Promise.all([
    prisma.jobPhoto.findMany({
      where: userId ? { uploadedById: userId } : undefined,
      include: { uploadedBy: true, job: true },
      orderBy: { createdAt: "desc" },
      take: 60,
    }),
    prisma.marketplaceListingPhoto.findMany({
      where: userId ? { uploadedById: userId } : undefined,
      include: { uploadedBy: true, listing: true },
      orderBy: { createdAt: "desc" },
      take: 60,
    }),
    prisma.datingPhoto.findMany({
      include: { profile: { include: { user: true } } },
      orderBy: { createdAt: "desc" },
      take: 40,
    }),
  ]);
  const flags = await prisma.mediaFlag.findMany({ where: { status: "open" }, orderBy: { createdAt: "desc" } });
  return {
    items: [
      ...jobPhotos.map((photo) => ({ id: photo.id, type: "job", user: photo.uploadedBy.name, label: photo.job.title, hidden: photo.hiddenFromUsers, legalHold: photo.legalHold })),
      ...listingPhotos.map((photo) => ({ id: photo.id, type: "listing", user: photo.uploadedBy.name, label: photo.listing.title, hidden: false, legalHold: photo.legalHold })),
      ...datingPhotos.map((photo) => ({ id: photo.id, type: "dating", user: photo.profile.user.name, label: "Dating photo", hidden: !photo.profile.active, legalHold: false })),
    ],
    flags,
  };
}

export async function integrationStatus() {
  return {
    stripe: { configured: stripeEnabled(), publishableConfigured: Boolean(env.stripePublishableKey), webhookConfigured: Boolean(env.stripeWebhookSecret) },
    email: { provider: env.emailProvider, configured: env.emailProvider !== "resend" || Boolean(env.resendApiKey) },
    storage: { r2Configured: Boolean(env.r2BucketName), mode: env.r2AccessKeyId ? "r2" : "local-or-binding" },
    checkr: { configured: checkrEnabled() },
    database: { ok: true },
  };
}

export async function runDueScheduledActions() {
  const due = await prisma.scheduledAction.findMany({ where: { status: "scheduled", runAt: { lte: new Date() } } });
  for (const action of due) {
    const payload = JSON.parse(action.payload || "{}") as Record<string, string>;
    if (action.kind === "broadcast") {
      await sendOwnerBroadcast({
        audience: payload.audience === "active_members" ? "active_members" : "all_users",
        subject: payload.subject || "Bunny update",
        message: payload.message || "",
      });
    }
    await prisma.scheduledAction.update({ where: { id: action.id }, data: { status: "done", ranAt: new Date() } });
  }
  const expired = await prisma.user.findMany({
    where: { suspended: true, banned: false, suspendedUntil: { lte: new Date() } },
  });
  for (const user of expired) {
    await prisma.user.update({
      where: { id: user.id },
      data: { suspended: false, suspendedAt: null, suspendedUntil: null, suspendedReason: "" },
    });
  }
  return { ran: due.length, unsuspended: expired.length };
}

export async function createBackup(admin: User, label: string) {
  const snapshot = {
    exportedAt: new Date().toISOString(),
    users: await prisma.user.findMany({
      select: { id: true, email: true, name: true, city: true, country: true, membershipStatus: true, suspended: true, banned: true, createdAt: true },
    }),
    jobs: await prisma.job.findMany(),
    services: await prisma.helperService.findMany(),
    listings: await prisma.marketplaceListing.findMany(),
    payments: await prisma.jobPayment.findMany(),
    reports: await prisma.platformReport.findMany(),
  };
  const raw = JSON.stringify(snapshot);
  const record = await prisma.backupRecord.create({
    data: { label: label || "Manual restore point", sizeBytes: raw.length, snapshot: raw },
  });
  await writeAuditLog({ actorId: admin.id, action: "create_backup", targetType: "backup", targetId: record.id, details: record.label });
  return record;
}

export async function slaBoard() {
  const now = Date.now();
  const [reports, tickets, disputes] = await Promise.all([
    prisma.platformReport.findMany({ where: { status: { in: ["open", "in_review", "escalated"] } }, take: 40 }),
    prisma.supportTicket.findMany({ where: { status: { not: "resolved" } }, take: 40 }),
    prisma.dispute.findMany({ where: { status: "open" }, take: 40 }),
  ]);
  const ageHours = (date: Date) => Math.round((now - date.getTime()) / 36e5);
  return {
    reports: reports.map((item) => ({ id: item.id, ageHours: ageHours(item.createdAt), overdue: ageHours(item.createdAt) > 24 })),
    tickets: tickets.map((item) => ({ id: item.id, ageHours: ageHours(item.createdAt), overdue: ageHours(item.createdAt) > 12 })),
    disputes: disputes.map((item) => ({ id: item.id, ageHours: ageHours(item.createdAt), overdue: ageHours(item.createdAt) > 48 })),
  };
}

export async function moderatorStats() {
  const logs = await prisma.adminAuditLog.groupBy({
    by: ["actorId"],
    _count: { actorId: true },
  });
  const users = await prisma.user.findMany({ where: { id: { in: logs.map((row) => row.actorId) } }, select: { id: true, name: true } });
  return {
    moderators: logs.map((row) => ({
      actorId: row.actorId,
      name: users.find((user) => user.id === row.actorId)?.name || row.actorId,
      actions: row._count.actorId,
    })),
  };
}

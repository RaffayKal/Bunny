import { prisma } from "../db.js";
import { HttpError } from "./http.js";
import { vaultLedger, vaultSummary } from "./ownerBanks.js";

export const ADMIN_METRIC_KEYS = [
  "total-users",
  "active-members",
  "membership-revenue",
  "protected-payment-held",
  "released-to-helpers",
  "refunded",
  "open-disputes",
  "bookings",
  "held-in-vault",
  "total-collected",
  "total-withdrawn-to-bank",
  "dating-profiles",
  "active-dating-profiles",
  "open-dating-reports",
  "mutual-dating-matches",
  "active-marketplace-listings",
  "pending-sold-listings",
  "marketplace-offers",
  "open-marketplace-reports",
] as const;

export type AdminMetricKey = (typeof ADMIN_METRIC_KEYS)[number];

export type AdminMetricField = { label: string; value: string };

export type AdminMetricItem = {
  id: string;
  title: string;
  subtitle?: string;
  badge?: string;
  amount?: number;
  currency?: string;
  fields: AdminMetricField[];
};

export type AdminMetricDrilldown = {
  metricKey: AdminMetricKey;
  title: string;
  count: number;
  amount: number | null;
  emptyMessage: string;
  summary: AdminMetricField[];
  items: AdminMetricItem[];
};

const BOOKING_STATUSES = ["open", "pending_acceptance", "hired", "in_progress", "awaiting_signoff", "completed", "disputed"] as const;
const HELD_PAYMENT_STATUSES = ["held", "held_in_escrow", "disputed", "authorized"] as const;
const RELEASED_PAYMENT_STATUSES = ["released", "partially_refunded"] as const;
const ITEM_LIMIT = 250;

function isAdminMetricKey(value: string): value is AdminMetricKey {
  return (ADMIN_METRIC_KEYS as readonly string[]).includes(value);
}

function iso(value: Date | null | undefined) {
  return value ? value.toISOString() : "";
}

function dateLabel(value: Date | null | undefined) {
  return value ? value.toISOString() : "—";
}

function money(amount: number, currency = "USD") {
  return `${currency} ${amount.toFixed(2)}`;
}

function locationLabel(city?: string | null, country?: string | null) {
  const parts = [city?.trim(), country?.trim()].filter(Boolean);
  return parts.length ? parts.join(", ") : "—";
}

function roleLabel(user: { isAdmin: boolean; offerServices: boolean }) {
  if (user.isAdmin) return "Admin";
  if (user.offerServices) return "Helper";
  return "Hirer";
}

function bookingBucket(status: string) {
  if (status === "open" || status === "pending_acceptance" || status === "hired") return "open";
  if (status === "in_progress") return "in progress";
  if (status === "awaiting_signoff") return "awaiting sign-off";
  if (status === "completed") return "completed";
  if (status === "disputed") return "disputed";
  return status.replaceAll("_", " ");
}

async function listMutualDatingMatches() {
  const likes = await prisma.datingAction.findMany({
    where: { action: "interested" },
    include: { fromUser: true, toUser: true },
    orderBy: { createdAt: "asc" },
  });
  const byPair = new Map(likes.map((item) => [`${item.fromUserId}:${item.toUserId}`, item]));
  const matches: Array<{
    id: string;
    userA: { id: string; name: string; email: string };
    userB: { id: string; name: string; email: string };
    matchedAt: Date;
  }> = [];
  for (const like of likes) {
    if (like.fromUserId >= like.toUserId) continue;
    const reverse = byPair.get(`${like.toUserId}:${like.fromUserId}`);
    if (!reverse) continue;
    const matchedAt = like.createdAt > reverse.createdAt ? like.createdAt : reverse.createdAt;
    matches.push({
      id: `${like.fromUserId}:${like.toUserId}`,
      userA: { id: like.fromUser.id, name: like.fromUser.name, email: like.fromUser.email },
      userB: { id: like.toUser.id, name: like.toUser.name, email: like.toUser.email },
      matchedAt,
    });
  }
  return matches.sort((a, b) => b.matchedAt.getTime() - a.matchedAt.getTime());
}

export async function getAdminMetricDrilldown(metricKey: string): Promise<AdminMetricDrilldown> {
  if (!isAdminMetricKey(metricKey)) {
    throw new HttpError(404, "Unknown admin metric");
  }

  switch (metricKey) {
    case "total-users": {
      const users = await prisma.user.findMany({ orderBy: { createdAt: "desc" }, take: ITEM_LIMIT });
      const count = await prisma.user.count();
      return {
        metricKey,
        title: "Total users",
        count,
        amount: null,
        emptyMessage: "No user accounts yet.",
        summary: [{ label: "Accounts", value: String(count) }],
        items: users.map((user) => ({
          id: user.id,
          title: user.name,
          subtitle: user.email,
          badge: user.isAdmin ? "Admin" : roleLabel(user),
          fields: [
            { label: "Email", value: user.email },
            { label: "Role", value: roleLabel(user) },
            { label: "Membership", value: user.membershipStatus },
            { label: "Membership source", value: user.membershipSource || "—" },
            { label: "Signed up", value: dateLabel(user.createdAt) },
            { label: "Location", value: locationLabel(user.city, user.country) },
            { label: "Account", value: user.suspended ? "Suspended" : "Active" },
          ],
        })),
      };
    }
    case "active-members": {
      const users = await prisma.user.findMany({
        where: { membershipStatus: "active" },
        orderBy: { membershipExpiresAt: "desc" },
        take: ITEM_LIMIT,
      });
      const count = await prisma.user.count({ where: { membershipStatus: "active" } });
      return {
        metricKey,
        title: "Active members",
        count,
        amount: null,
        emptyMessage: "No active members right now.",
        summary: [{ label: "Active members", value: String(count) }],
        items: users.map((user) => ({
          id: user.id,
          title: user.name,
          subtitle: user.email,
          badge: user.membershipSource || "member",
          fields: [
            { label: "Email", value: user.email },
            { label: "Membership source", value: user.membershipSource || "—" },
            { label: "Stripe customer", value: user.stripeCustomerId || "—" },
            { label: "Stripe subscription", value: user.stripeSubscriptionId || "—" },
            { label: "Expires / renews", value: dateLabel(user.membershipExpiresAt) },
            { label: "Location", value: locationLabel(user.city, user.country) },
          ],
        })),
      };
    }
    case "membership-revenue": {
      const [payments, aggregate] = await Promise.all([
        prisma.membershipPayment.findMany({
          where: { status: "approved" },
          include: { user: true },
          orderBy: { createdAt: "desc" },
          take: ITEM_LIMIT,
        }),
        prisma.membershipPayment.aggregate({ where: { status: "approved" }, _sum: { amount: true }, _count: true }),
      ]);
      const amount = aggregate._sum.amount || 0;
      return {
        metricKey,
        title: "Membership revenue",
        count: aggregate._count,
        amount,
        emptyMessage: "No approved membership payments yet.",
        summary: [
          { label: "Approved payments", value: String(aggregate._count) },
          { label: "Revenue", value: money(amount) },
        ],
        items: payments.map((payment) => ({
          id: payment.id,
          title: payment.user.name,
          subtitle: payment.user.email,
          badge: payment.status,
          amount: payment.amount,
          currency: payment.currency,
          fields: [
            { label: "Email", value: payment.user.email },
            { label: "Amount", value: money(payment.amount, payment.currency) },
            { label: "Status", value: payment.status },
            { label: "Source", value: payment.source },
            { label: "Date", value: dateLabel(payment.paidAt || payment.createdAt) },
            { label: "Reference", value: payment.receiptNumber || payment.referenceCode },
          ],
        })),
      };
    }
    case "protected-payment-held": {
      const where = { status: { in: [...HELD_PAYMENT_STATUSES] } };
      const [payments, aggregate] = await Promise.all([
        prisma.jobPayment.findMany({
          where,
          include: { job: true, hirer: true, worker: true },
          orderBy: { createdAt: "desc" },
          take: ITEM_LIMIT,
        }),
        prisma.jobPayment.aggregate({ where, _sum: { amount: true }, _count: true }),
      ]);
      const amount = aggregate._sum.amount || 0;
      return {
        metricKey,
        title: "Protected Payment held",
        count: aggregate._count,
        amount,
        emptyMessage: "No Protected Payments are currently held.",
        summary: [
          { label: "Held payments", value: String(aggregate._count) },
          { label: "Amount held", value: money(amount) },
        ],
        items: payments.map((payment) => ({
          id: payment.id,
          title: payment.job.title,
          subtitle: `${payment.hirer.name} → ${payment.worker.name}`,
          badge: payment.status.replaceAll("_", " "),
          amount: payment.amount,
          currency: payment.currency,
          fields: [
            { label: "Amount", value: money(payment.amount, payment.currency) },
            { label: "Status", value: payment.status.replaceAll("_", " ") },
            { label: "Hirer", value: `${payment.hirer.name} · ${payment.hirer.email}` },
            { label: "Helper", value: `${payment.worker.name} · ${payment.worker.email}` },
            { label: "Job", value: payment.job.title },
            { label: "Date", value: dateLabel(payment.createdAt) },
            { label: "Reference", value: payment.receiptNumber },
          ],
        })),
      };
    }
    case "released-to-helpers": {
      const where = { status: { in: [...RELEASED_PAYMENT_STATUSES] } };
      const payments = await prisma.jobPayment.findMany({
        where,
        include: { job: true, hirer: true, worker: true },
        orderBy: { releasedAt: "desc" },
        take: ITEM_LIMIT,
      });
      const allReleased = await prisma.jobPayment.findMany({
        where,
        select: { amount: true, refundedAmount: true },
      });
      const amount = allReleased.reduce((sum, payment) => sum + (payment.amount - payment.refundedAmount), 0);
      return {
        metricKey,
        title: "Released to helpers",
        count: allReleased.length,
        amount,
        emptyMessage: "No payments have been released to helpers yet.",
        summary: [
          { label: "Released payments", value: String(allReleased.length) },
          { label: "Released amount", value: money(amount) },
        ],
        items: payments.map((payment) => {
          const releasedAmount = payment.amount - payment.refundedAmount;
          return {
            id: payment.id,
            title: payment.job.title,
            subtitle: `${payment.worker.name} received ${money(releasedAmount, payment.currency)}`,
            badge: payment.status.replaceAll("_", " "),
            amount: releasedAmount,
            currency: payment.currency,
            fields: [
              { label: "Released amount", value: money(releasedAmount, payment.currency) },
              { label: "Original amount", value: money(payment.amount, payment.currency) },
              { label: "Refunded", value: money(payment.refundedAmount, payment.currency) },
              { label: "Status", value: payment.status.replaceAll("_", " ") },
              { label: "Helper", value: `${payment.worker.name} · ${payment.worker.email}` },
              { label: "Hirer", value: `${payment.hirer.name} · ${payment.hirer.email}` },
              { label: "Date", value: dateLabel(payment.releasedAt || payment.createdAt) },
              { label: "Reference", value: payment.receiptNumber },
            ],
          };
        }),
      };
    }
    case "refunded": {
      const where = { refundedAmount: { gt: 0 } };
      const [payments, aggregate] = await Promise.all([
        prisma.jobPayment.findMany({
          where,
          include: { job: true, hirer: true, worker: true },
          orderBy: { refundedAt: "desc" },
          take: ITEM_LIMIT,
        }),
        prisma.jobPayment.aggregate({ _sum: { refundedAmount: true } }),
      ]);
      const amount = aggregate._sum.refundedAmount || 0;
      const count = await prisma.jobPayment.count({ where });
      return {
        metricKey,
        title: "Refunded",
        count,
        amount,
        emptyMessage: "No refunds have been issued yet.",
        summary: [
          { label: "Refunded payments", value: String(count) },
          { label: "Refunded amount", value: money(amount) },
        ],
        items: payments.map((payment) => ({
          id: payment.id,
          title: payment.job.title,
          subtitle: `${payment.hirer.name} refunded ${money(payment.refundedAmount, payment.currency)}`,
          badge: payment.status.replaceAll("_", " "),
          amount: payment.refundedAmount,
          currency: payment.currency,
          fields: [
            { label: "Refunded amount", value: money(payment.refundedAmount, payment.currency) },
            { label: "Original amount", value: money(payment.amount, payment.currency) },
            { label: "Status", value: payment.status.replaceAll("_", " ") },
            { label: "Hirer", value: `${payment.hirer.name} · ${payment.hirer.email}` },
            { label: "Helper", value: `${payment.worker.name} · ${payment.worker.email}` },
            { label: "Date", value: dateLabel(payment.refundedAt || payment.createdAt) },
            { label: "Reference", value: payment.receiptNumber },
          ],
        })),
      };
    }
    case "open-disputes": {
      const disputes = await prisma.dispute.findMany({
        where: { status: "open" },
        include: { job: { include: { hiredHelper: true } }, hirer: true },
        orderBy: { createdAt: "desc" },
        take: ITEM_LIMIT,
      });
      const count = await prisma.dispute.count({ where: { status: "open" } });
      return {
        metricKey,
        title: "Open disputes",
        count,
        amount: null,
        emptyMessage: "No open disputes.",
        summary: [{ label: "Open disputes", value: String(count) }],
        items: disputes.map((dispute) => ({
          id: dispute.id,
          title: dispute.job.title,
          subtitle: `${dispute.hirer.name} · ${dispute.reason.replaceAll("_", " ")}`,
          badge: dispute.status,
          fields: [
            { label: "Reporter / hirer", value: `${dispute.hirer.name} · ${dispute.hirer.email}` },
            { label: "Helper", value: dispute.job.hiredHelper ? `${dispute.job.hiredHelper.name} · ${dispute.job.hiredHelper.email}` : "—" },
            { label: "Job / booking", value: dispute.job.title },
            { label: "Reason", value: dispute.reason.replaceAll("_", " ") },
            { label: "Details", value: dispute.details || "—" },
            { label: "Status", value: dispute.status },
            { label: "Date", value: dateLabel(dispute.createdAt) },
            { label: "Reference", value: dispute.id },
          ],
        })),
      };
    }
    case "bookings": {
      const where = { status: { in: [...BOOKING_STATUSES] } };
      const [jobs, open, inProgress, awaitingSignoff, completed, disputed] = await Promise.all([
        prisma.job.findMany({
          where,
          include: { poster: true, hiredHelper: true, payment: true },
          orderBy: { createdAt: "desc" },
          take: ITEM_LIMIT,
        }),
        prisma.job.count({ where: { status: { in: ["open", "pending_acceptance", "hired"] } } }),
        prisma.job.count({ where: { status: "in_progress" } }),
        prisma.job.count({ where: { status: "awaiting_signoff" } }),
        prisma.job.count({ where: { status: "completed" } }),
        prisma.job.count({ where: { status: "disputed" } }),
      ]);
      const count = open + inProgress + awaitingSignoff + completed + disputed;
      return {
        metricKey,
        title: "Bookings",
        count,
        amount: null,
        emptyMessage: "No bookings yet.",
        summary: [
          { label: "Open", value: String(open) },
          { label: "In progress", value: String(inProgress) },
          { label: "Awaiting sign-off", value: String(awaitingSignoff) },
          { label: "Completed", value: String(completed) },
          { label: "Disputed", value: String(disputed) },
        ],
        items: jobs.map((job) => ({
          id: job.id,
          title: job.title,
          subtitle: `${job.poster.name} → ${job.hiredHelper?.name || "No helper yet"}`,
          badge: bookingBucket(job.status),
          amount: job.agreedAmount || job.budgetAmount,
          currency: job.currency,
          fields: [
            { label: "Status", value: `${bookingBucket(job.status)} (${job.status.replaceAll("_", " ")})` },
            { label: "Hirer", value: `${job.poster.name} · ${job.poster.email}` },
            { label: "Helper", value: job.hiredHelper ? `${job.hiredHelper.name} · ${job.hiredHelper.email}` : "—" },
            { label: "Amount", value: money(job.agreedAmount || job.budgetAmount, job.currency) },
            { label: "Payment", value: job.payment?.status.replaceAll("_", " ") || "—" },
            { label: "Date", value: dateLabel(job.createdAt) },
            { label: "Reference", value: job.id },
          ],
        })),
      };
    }
    case "held-in-vault": {
      const [vault, ledger] = await Promise.all([vaultSummary(), vaultLedger()]);
      return {
        metricKey,
        title: "Held in Vault (Available)",
        count: ledger.length,
        amount: vault.heldInVault,
        emptyMessage: "The vault has no membership deposits or withdrawals yet.",
        summary: [
          { label: "Available in vault", value: money(vault.heldInVault) },
          { label: "Total collected", value: money(vault.totalCollected) },
          { label: "Withdrawn to bank", value: money(vault.totalWithdrawnToBank) },
        ],
        items: [...ledger].reverse().map((entry) => ({
          id: entry.id,
          title: entry.type === "deposit" ? `${entry.userName} membership deposit` : `Withdrawal to ${entry.bankName || "bank"}`,
          subtitle: entry.userEmail || (entry.last4 ? `•••• ${entry.last4}` : entry.userName),
          badge: entry.direction === "in" ? "in" : "out",
          amount: entry.amount,
          currency: entry.currency,
          fields: [
            { label: "Type", value: entry.type },
            { label: "Amount", value: money(entry.amount, entry.currency) },
            { label: "Status", value: entry.status },
            { label: "User / payee", value: entry.userName },
            { label: "Email", value: entry.userEmail || "—" },
            { label: "Date", value: entry.createdAt },
            { label: "Reference", value: entry.receiptNumber },
          ],
        })),
      };
    }
    case "total-collected": {
      const [payments, vault, count] = await Promise.all([
        prisma.membershipPayment.findMany({
          where: { status: "approved" },
          include: { user: true },
          orderBy: { createdAt: "desc" },
          take: ITEM_LIMIT,
        }),
        vaultSummary(),
        prisma.membershipPayment.count({ where: { status: "approved" } }),
      ]);
      return {
        metricKey,
        title: "Total Collected",
        count,
        amount: vault.totalCollected,
        emptyMessage: "No membership revenue has been collected yet.",
        summary: [{ label: "Total collected", value: money(vault.totalCollected) }],
        items: payments.map((payment) => ({
          id: payment.id,
          title: payment.user.name,
          subtitle: payment.user.email,
          badge: payment.status,
          amount: payment.amount,
          currency: payment.currency,
          fields: [
            { label: "Amount", value: money(payment.amount, payment.currency) },
            { label: "Status", value: payment.status },
            { label: "Member", value: `${payment.user.name} · ${payment.user.email}` },
            { label: "Date", value: dateLabel(payment.paidAt || payment.createdAt) },
            { label: "Reference", value: payment.receiptNumber || payment.referenceCode },
          ],
        })),
      };
    }
    case "total-withdrawn-to-bank": {
      const payouts = await prisma.ownerPayout.findMany({
        where: { status: { in: ["paid", "pending"] } },
        orderBy: { createdAt: "desc" },
        take: ITEM_LIMIT,
      });
      const aggregate = await prisma.ownerPayout.aggregate({
        where: { status: { in: ["paid", "pending"] } },
        _sum: { amount: true },
        _count: true,
      });
      const amount = aggregate._sum.amount || 0;
      return {
        metricKey,
        title: "Total Withdrawn to Bank",
        count: aggregate._count,
        amount,
        emptyMessage: "No vault withdrawals to the owner bank yet.",
        summary: [{ label: "Withdrawn to bank", value: money(amount) }],
        items: payouts.map((payout) => ({
          id: payout.id,
          title: payout.bankName || "Owner bank",
          subtitle: payout.holderName || "Bunny owner",
          badge: payout.status,
          amount: payout.amount,
          currency: payout.currency,
          fields: [
            { label: "Amount", value: money(payout.amount, payout.currency) },
            { label: "Status", value: payout.status },
            { label: "Bank", value: payout.bankName ? `${payout.bankName} •••• ${payout.last4}` : "—" },
            { label: "Holder", value: payout.holderName || "—" },
            { label: "Date", value: dateLabel(payout.paidAt || payout.createdAt) },
            { label: "Reference", value: payout.receiptNumber },
          ],
        })),
      };
    }
    case "dating-profiles":
    case "active-dating-profiles": {
      const activeOnly = metricKey === "active-dating-profiles";
      const where = activeOnly ? { active: true, user: { suspended: false } } : {};
      const [profiles, count] = await Promise.all([
        prisma.datingProfile.findMany({
          where,
          include: { user: true },
          orderBy: { createdAt: "desc" },
          take: ITEM_LIMIT,
        }),
        prisma.datingProfile.count({ where }),
      ]);
      return {
        metricKey,
        title: activeOnly ? "Active Dating profiles" : "Dating profiles",
        count,
        amount: null,
        emptyMessage: activeOnly ? "No active Dating profiles." : "No Dating profiles yet.",
        summary: [{ label: activeOnly ? "Active profiles" : "Dating profiles", value: String(count) }],
        items: profiles.map((profile) => ({
          id: profile.id,
          title: profile.user.name,
          subtitle: profile.lookingFor || profile.bio || profile.user.email,
          badge: profile.active && !profile.user.suspended ? "active" : "paused",
          fields: [
            { label: "Email", value: profile.user.email },
            { label: "Display name", value: profile.user.name },
            { label: "Headline", value: profile.lookingFor || profile.bio || "—" },
            { label: "Age", value: profile.age >= 18 ? String(profile.age) : "—" },
            { label: "City", value: locationLabel(profile.city, profile.country) },
            { label: "Status", value: profile.active && !profile.user.suspended ? "Active" : "Paused" },
            { label: "Created", value: dateLabel(profile.createdAt) },
          ],
        })),
      };
    }
    case "open-dating-reports": {
      const reports = await prisma.datingReport.findMany({
        where: { status: "open" },
        include: { reporter: true, reported: true },
        orderBy: { createdAt: "desc" },
        take: ITEM_LIMIT,
      });
      const count = await prisma.datingReport.count({ where: { status: "open" } });
      return {
        metricKey,
        title: "Open Dating reports",
        count,
        amount: null,
        emptyMessage: "No open Dating reports.",
        summary: [{ label: "Open Dating reports", value: String(count) }],
        items: reports.map((report) => ({
          id: report.id,
          title: `${report.reporter.name} reported ${report.reported.name}`,
          subtitle: report.reason,
          badge: report.status,
          fields: [
            { label: "Reporter", value: `${report.reporter.name} · ${report.reporter.email}` },
            { label: "Reported user", value: `${report.reported.name} · ${report.reported.email}` },
            { label: "Reason", value: report.reason },
            { label: "Details", value: report.details || "—" },
            { label: "Status", value: report.status },
            { label: "Date", value: dateLabel(report.createdAt) },
          ],
        })),
      };
    }
    case "mutual-dating-matches": {
      const matches = await listMutualDatingMatches();
      return {
        metricKey,
        title: "Mutual Dating matches",
        count: matches.length,
        amount: null,
        emptyMessage: "No mutual Dating matches yet.",
        summary: [{ label: "Mutual matches", value: String(matches.length) }],
        items: matches.slice(0, ITEM_LIMIT).map((match) => ({
          id: match.id,
          title: `${match.userA.name} ↔ ${match.userB.name}`,
          subtitle: `${match.userA.email} · ${match.userB.email}`,
          badge: "matched",
          fields: [
            { label: "First member", value: `${match.userA.name} · ${match.userA.email}` },
            { label: "Second member", value: `${match.userB.name} · ${match.userB.email}` },
            { label: "Match date", value: iso(match.matchedAt) },
          ],
        })),
      };
    }
    case "active-marketplace-listings":
    case "pending-sold-listings": {
      const pendingSold = metricKey === "pending-sold-listings";
      const where = pendingSold ? { status: { in: ["pending", "sold"] } } : { status: "active" };
      const [listings, count, pending, sold] = await Promise.all([
        prisma.marketplaceListing.findMany({
          where,
          include: { seller: true },
          orderBy: { updatedAt: "desc" },
          take: ITEM_LIMIT,
        }),
        prisma.marketplaceListing.count({ where }),
        pendingSold ? prisma.marketplaceListing.count({ where: { status: "pending" } }) : Promise.resolve(0),
        pendingSold ? prisma.marketplaceListing.count({ where: { status: "sold" } }) : Promise.resolve(0),
      ]);
      return {
        metricKey,
        title: pendingSold ? "Pending / sold listings" : "Active Marketplace listings",
        count,
        amount: null,
        emptyMessage: pendingSold ? "No pending or sold Marketplace listings." : "No active Marketplace listings.",
        summary: pendingSold
          ? [
              { label: "Pending", value: String(pending) },
              { label: "Sold", value: String(sold) },
            ]
          : [{ label: "Active listings", value: String(count) }],
        items: listings.map((listing) => ({
          id: listing.id,
          title: listing.title,
          subtitle: `${listing.seller.name} · ${listing.seller.email}`,
          badge: listing.status,
          amount: listing.priceCents / 100,
          currency: "USD",
          fields: [
            { label: "Seller", value: `${listing.seller.name} · ${listing.seller.email}` },
            { label: "Price", value: money(listing.priceCents / 100) },
            { label: "Status", value: listing.status },
            { label: "Category", value: listing.category },
            { label: "City", value: locationLabel(listing.city, listing.country) },
            { label: "Date", value: dateLabel(listing.updatedAt || listing.createdAt) },
          ],
        })),
      };
    }
    case "marketplace-offers": {
      const offers = await prisma.marketplaceOffer.findMany({
        include: { listing: { include: { seller: true } }, buyer: true },
        orderBy: { createdAt: "desc" },
        take: ITEM_LIMIT,
      });
      const count = await prisma.marketplaceOffer.count();
      return {
        metricKey,
        title: "Marketplace offers",
        count,
        amount: null,
        emptyMessage: "No Marketplace offers yet.",
        summary: [{ label: "Offers", value: String(count) }],
        items: offers.map((offer) => ({
          id: offer.id,
          title: offer.listing.title,
          subtitle: `${offer.buyer.name} offered ${money(offer.amountCents / 100)}`,
          badge: offer.status,
          amount: offer.amountCents / 100,
          currency: "USD",
          fields: [
            { label: "Listing", value: offer.listing.title },
            { label: "Buyer", value: `${offer.buyer.name} · ${offer.buyer.email}` },
            { label: "Seller", value: `${offer.listing.seller.name} · ${offer.listing.seller.email}` },
            { label: "Offer amount", value: money(offer.amountCents / 100) },
            { label: "Status", value: offer.status },
            { label: "Date", value: dateLabel(offer.createdAt) },
          ],
        })),
      };
    }
    case "open-marketplace-reports": {
      const reports = await prisma.marketplaceReport.findMany({
        where: { status: "open" },
        include: { reporter: true, listing: { include: { seller: true } } },
        orderBy: { createdAt: "desc" },
        take: ITEM_LIMIT,
      });
      const count = await prisma.marketplaceReport.count({ where: { status: "open" } });
      return {
        metricKey,
        title: "Open Marketplace reports",
        count,
        amount: null,
        emptyMessage: "No open Marketplace reports.",
        summary: [{ label: "Open Marketplace reports", value: String(count) }],
        items: reports.map((report) => ({
          id: report.id,
          title: report.listing.title,
          subtitle: `${report.reporter.name} · ${report.reason}`,
          badge: report.status,
          fields: [
            { label: "Listing", value: report.listing.title },
            { label: "Seller", value: `${report.listing.seller.name} · ${report.listing.seller.email}` },
            { label: "Reporter", value: `${report.reporter.name} · ${report.reporter.email}` },
            { label: "Reason", value: report.reason },
            { label: "Details", value: report.details || "—" },
            { label: "Status", value: report.status },
            { label: "Date", value: dateLabel(report.createdAt) },
          ],
        })),
      };
    }
    default: {
      const exhaustive: never = metricKey;
      throw new HttpError(404, `Unknown admin metric: ${exhaustive}`);
    }
  }
}

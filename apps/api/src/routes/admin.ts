import { Router } from "express";
import { z } from "zod";
import { MEMBERSHIP_DAYS, isSupportedCountry } from "@bunny/shared";
import { prisma } from "../db.js";
import { serializeAuditLog, writeAuditLog } from "../lib/audit.js";
import { asyncHandler, HttpError, routeParam } from "../lib/http.js";
import { serializeJobPayment, freezeJobPayment, refundJobPayment, releaseJobPayment } from "../lib/payments.js";
import {
  addDemoOwnerBank,
  listOwnerPayoutState,
  refreshStripeOwnerBanks,
  removeOwnerBank,
  setHoldPayoutsInVault,
  setPrimaryOwnerBank,
  stripePayoutDashboardUrl,
  transferMembershipRevenueToPrimary,
  vaultLedger,
  vaultSummary,
} from "../lib/ownerBanks.js";
import { assertNoRawBankNumbers } from "../lib/ids.js";
import { backfillPhotoRetention, enableLegalHoldForJob, photoKindLabel, photoRetentionDate, releaseDisputeLegalHolds, removePhotoFile, serializePhoto } from "../lib/photos.js";
import {
  SETTING_KEYS,
  ensurePlatformDefaults,
  getAllowNewSignups,
  getAnnouncementBanner,
  getDatingActive,
  getDatingEnabled,
  getJobsEnabled,
  getMaintenanceMode,
  getMarketplaceEnabled,
  getMembershipPriceCents,
  getPhotoRetentionDays,
  getSignOffWindowHours,
  listPlatformCategories,
  slugifyCategory,
  writeSetting,
} from "../lib/settings.js";
import { sendOwnerBroadcast } from "../lib/broadcast.js";
import { executeOwnerWrite, OWNER_HELPERS, runOwnerAssistant } from "../lib/ownerAssistant.js";
import { isMembershipActive, reliabilityStats } from "../lib/users.js";
import { requireAdmin, requireAuth, type AuthedRequest } from "../middleware/auth.js";
import { enforceStaffAccess } from "../lib/permissions.js";
import { communityOverviewCounts } from "../lib/adminCommunity.js";
import { getAdminMetricDrilldown } from "../lib/adminMetrics.js";
import { permanentlyDeleteUserAccount } from "../lib/accountDeletion.js";
import {
  deleteDisputeRecord,
  deleteJobMessage,
  deleteJobOffer,
  deletePlatformCategory,
  permanentlyDeleteJob,
  permanentlyDeleteJobPhoto,
} from "../lib/adminDeletion.js";
import { registerAdminCommunityRoutes } from "./adminCommunity.js";
import { registerAdminControlRoutes } from "./adminControl.js";
import { registerAdminOperatorRoutes } from "./adminOperator.js";
import { registerAdminPlatformRoutes } from "./adminPlatform.js";
import { assertAccountCanBeDeleted } from "../lib/accountDeletion.js";
import { listOpsEscalations, OPS_STATUSES, replyOpsEscalation, updateOpsEscalation } from "../lib/ops.js";
import {
  approveVerificationSubmission,
  listAdminVerifications,
  readVerificationSelfie,
  rejectVerificationSubmission,
} from "../lib/verificationReview.js";

export const adminRouter = Router();

adminRouter.use(requireAuth, requireAdmin);
adminRouter.use((req, _res, next) => {
  try {
    enforceStaffAccess((req as AuthedRequest).user, req.method, req.path);
    next();
  } catch (error) {
    next(error);
  }
});
registerAdminCommunityRoutes(adminRouter);
registerAdminControlRoutes(adminRouter);
registerAdminOperatorRoutes(adminRouter);
registerAdminPlatformRoutes(adminRouter);

function pageParams(query: Record<string, unknown>) {
  const page = Math.max(1, Number(query.page) || 1);
  const pageSize = Math.min(50, Math.max(1, Number(query.pageSize) || 20));
  return { page, pageSize, skip: (page - 1) * pageSize };
}

async function serializeAdminUser(userId: string) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  const stats = await reliabilityStats(user);
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    country: user.country,
    city: user.city,
    postalCode: user.postalCode,
    isAdmin: user.isAdmin,
    offerServices: user.offerServices,
    membershipStatus: user.membershipStatus,
    membershipActive: isMembershipActive(user),
    membershipExpiresAt: user.membershipExpiresAt?.toISOString() ?? null,
    membershipSource: user.membershipSource,
    reliabilityPercent: stats.reliabilityPercent,
    completedJobsCount: stats.completedJobsCount,
    noShowCount: user.noShowCount,
    helperCancelCount: user.helperCancelCount,
    averageRating: stats.averageRating,
    reviewCount: stats.reviewCount,
    topBunny: stats.topBunny,
    verifiedBadge: user.verifiedBadge,
    backgroundCheckedBadge: user.backgroundCheckedBadge,
    backgroundCheckStatus: user.backgroundCheckStatus,
    suspended: user.suspended,
    suspendedAt: user.suspendedAt?.toISOString() ?? null,
    suspendedReason: user.suspendedReason,
    banned: user.banned,
    bannedAt: user.bannedAt?.toISOString() ?? null,
    bannedReason: user.bannedReason,
    payoutAccountStatus: user.payoutAccountStatus,
    payoutBankName: user.payoutBankName,
    payoutLast4: user.payoutLast4,
    createdAt: user.createdAt.toISOString(),
  };
}

async function serializeDispute(disputeId: string) {
  const dispute = await prisma.dispute.findUniqueOrThrow({
    where: { id: disputeId },
    include: {
      hirer: true,
      job: { include: { hiredHelper: true, photos: true, payment: true, messages: { include: { sender: true }, orderBy: { createdAt: "asc" } } } },
    },
  });
  return {
    id: dispute.id,
    jobId: dispute.jobId,
    reason: dispute.reason,
    details: dispute.details,
    status: dispute.status,
    resolution: dispute.resolution,
    resolutionNote: dispute.resolutionNote,
    refundAmount: dispute.refundAmount,
    createdAt: dispute.createdAt.toISOString(),
    resolvedAt: dispute.resolvedAt?.toISOString() ?? null,
    hirerName: dispute.hirer.name,
    helperName: dispute.job.hiredHelper?.name || "",
    jobTitle: dispute.job.title,
    photos: dispute.job.photos.filter((photo) => photo.kind === "dispute").map(serializePhoto),
    completionPhotos: dispute.job.photos.filter((photo) => photo.kind === "completion").map(serializePhoto),
    completionNote: dispute.job.completionNote,
    paymentStatus: dispute.job.payment?.status || "",
    paymentAmount: dispute.job.payment?.amount || 0,
    currency: dispute.job.payment?.currency || dispute.job.currency,
    messages: dispute.job.messages.map((message) => ({
      id: message.id,
      jobId: message.jobId,
      body: message.body,
      createdAt: message.createdAt.toISOString(),
      sender: { id: message.sender.id, name: message.sender.name },
    })),
  };
}

async function serializeAdminBooking(jobId: string) {
  const job = await prisma.job.findUniqueOrThrow({
    where: { id: jobId },
    include: {
      poster: true,
      hiredHelper: true,
      payment: { include: { job: true, hirer: true, worker: true } },
      photos: true,
      dispute: true,
      messages: { include: { sender: true }, orderBy: { createdAt: "asc" } },
      offers: { include: { helper: true }, orderBy: { createdAt: "asc" } },
    },
  });
  return {
    id: job.id,
    title: job.title,
    category: job.category,
    description: job.description,
    status: job.status,
    isCustomRequest: job.isCustomRequest,
    country: job.country,
    city: job.city,
    address: job.address,
    amount: job.agreedAmount || job.budgetAmount,
    currency: job.currency,
    checkInPin: job.checkInPin || null,
    checkedInAt: job.checkedInAt?.toISOString() ?? null,
    acceptedAt: job.acceptedAt?.toISOString() ?? null,
    completionNote: job.completionNote,
    signOffDeadline: job.signOffDeadline?.toISOString() ?? null,
    cancelledBy: job.cancelledBy,
    createdAt: job.createdAt.toISOString(),
    hirer: { id: job.poster.id, name: job.poster.name, email: job.poster.email },
    helper: job.hiredHelper ? { id: job.hiredHelper.id, name: job.hiredHelper.name, email: job.hiredHelper.email } : null,
    payment: job.payment ? serializeJobPayment(job.payment) : null,
    photos: job.photos.map(serializePhoto),
    dispute: job.dispute
      ? {
          id: job.dispute.id,
          reason: job.dispute.reason,
          details: job.dispute.details,
          status: job.dispute.status,
          resolution: job.dispute.resolution,
          resolutionNote: job.dispute.resolutionNote,
        }
      : null,
    messages: job.messages.map((message) => ({
      id: message.id,
      jobId: message.jobId,
      body: message.body,
      createdAt: message.createdAt.toISOString(),
      sender: { id: message.sender.id, name: message.sender.name },
    })),
    offers: job.offers.map((offer) => ({
      id: offer.id,
      message: offer.message,
      status: offer.status,
      proposedAmount: offer.proposedAmount,
      helperName: offer.helper.name,
    })),
  };
}

adminRouter.get(
  "/overview",
  asyncHandler(async (_req, res) => {
    const [
      totalUsers,
      activeMembers,
      membershipRevenue,
      openBookings,
      inProgressBookings,
      awaitingSignoffBookings,
      completedBookings,
      disputedBookings,
      escrowHeld,
      releasedPayments,
      refunded,
      openDisputes,
      recentUsers,
      recentMemberships,
      recentBookings,
      recentDisputes,
      community,
      pendingVerifications,
    ] = await Promise.all([
      prisma.user.count(),
      prisma.user.count({ where: { membershipStatus: "active" } }),
      prisma.membershipPayment.aggregate({ where: { status: "approved" }, _sum: { amount: true } }),
      prisma.job.count({ where: { status: { in: ["open", "pending_acceptance", "hired"] } } }),
      prisma.job.count({ where: { status: "in_progress" } }),
      prisma.job.count({ where: { status: "awaiting_signoff" } }),
      prisma.job.count({ where: { status: "completed" } }),
      prisma.job.count({ where: { status: "disputed" } }),
      prisma.jobPayment.aggregate({
        where: { status: { in: ["held", "held_in_escrow", "disputed", "authorized"] } },
        _sum: { amount: true },
      }),
      prisma.jobPayment.findMany({
        where: { status: { in: ["released", "partially_refunded"] } },
        select: { amount: true, refundedAmount: true },
      }),
      prisma.jobPayment.aggregate({ _sum: { refundedAmount: true } }),
      prisma.dispute.count({ where: { status: "open" } }),
      prisma.user.findMany({ orderBy: { createdAt: "desc" }, take: 8 }),
      prisma.membershipPayment.findMany({
        where: { status: "approved" },
        include: { user: true },
        orderBy: { createdAt: "desc" },
        take: 8,
      }),
      prisma.job.findMany({
        where: { hiredHelperId: { not: null } },
        include: { poster: true, hiredHelper: true },
        orderBy: { createdAt: "desc" },
        take: 8,
      }),
      prisma.dispute.findMany({ include: { job: true, hirer: true }, orderBy: { createdAt: "desc" }, take: 8 }),
      communityOverviewCounts(),
      prisma.verificationSubmission.count({ where: { status: "pending" } }),
    ]);

    const activity = [
      ...recentUsers.map((user) => ({
        id: `user-${user.id}`,
        type: "signup",
        title: `${user.name} joined Bunny`,
        detail: user.email,
        createdAt: user.createdAt.toISOString(),
      })),
      ...recentMemberships.map((payment) => ({
        id: `membership-${payment.id}`,
        type: "membership",
        title: `${payment.user.name} paid membership`,
        detail: `$${payment.amount.toFixed(2)} ${payment.currency}`,
        createdAt: (payment.paidAt || payment.createdAt).toISOString(),
      })),
      ...recentBookings.map((job) => ({
        id: `booking-${job.id}`,
        type: "booking",
        title: job.title,
        detail: `${job.poster.name} → ${job.hiredHelper?.name || "helper"} · ${job.status.replaceAll("_", " ")}`,
        createdAt: job.createdAt.toISOString(),
      })),
      ...recentDisputes.map((dispute) => ({
        id: `dispute-${dispute.id}`,
        type: "dispute",
        title: `Dispute on ${dispute.job.title}`,
        detail: `${dispute.hirer.name} · ${dispute.reason.replaceAll("_", " ")}`,
        createdAt: dispute.createdAt.toISOString(),
      })),
    ]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 20);

    res.json({
      totals: {
        totalUsers,
        activeMembers,
        membershipRevenue: membershipRevenue._sum.amount || 0,
        bookings: {
          open: openBookings,
          inProgress: inProgressBookings,
          awaitingSignoff: awaitingSignoffBookings,
          completed: completedBookings,
          disputed: disputedBookings,
        },
        escrowHeld: escrowHeld._sum.amount || 0,
        protectedPaymentHeld: escrowHeld._sum.amount || 0,
        releasedToHelpers: releasedPayments.reduce((sum, payment) => sum + (payment.amount - payment.refundedAmount), 0),
        refunded: refunded._sum.refundedAmount || 0,
        openDisputes,
        dating: community.dating,
        marketplace: community.marketplace,
        pendingVerifications,
        vault: await vaultSummary(),
      },
      activity,
    });
  }),
);

adminRouter.get(
  "/metrics/:metricKey",
  asyncHandler(async (req, res) => {
    res.json(await getAdminMetricDrilldown(routeParam(req.params.metricKey)));
  }),
);

adminRouter.get(
  "/users",
  asyncHandler(async (req, res) => {
    const { page, pageSize, skip } = pageParams(req.query as Record<string, unknown>);
    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
    const country = typeof req.query.country === "string" ? req.query.country.toUpperCase() : "";
    const membership = typeof req.query.membership === "string" ? req.query.membership : "";
    const suspended = typeof req.query.suspended === "string" ? req.query.suspended : "";
    const role = typeof req.query.role === "string" ? req.query.role : "";
    const where = {
      country: country || undefined,
      membershipStatus: membership || undefined,
      suspended: suspended === "true" ? true : suspended === "false" ? false : undefined,
      isAdmin: role === "admin" ? true : undefined,
      offerServices: role === "helper" ? true : role === "hirer" ? false : undefined,
      OR: q
        ? [{ name: { contains: q } }, { email: { contains: q } }, { city: { contains: q } }]
        : undefined,
    };
    const [total, users] = await Promise.all([
      prisma.user.count({ where }),
      prisma.user.findMany({ where, orderBy: { createdAt: "desc" }, skip, take: pageSize }),
    ]);
    res.json({
      users: await Promise.all(users.map((user) => serializeAdminUser(user.id))),
      page,
      pageSize,
      total,
    });
  }),
);

adminRouter.get(
  "/users/:id",
  asyncHandler(async (req, res) => {
    const user = await prisma.user.findUnique({ where: { id: routeParam(req.params.id) } });
    if (!user) throw new HttpError(404, "User not found");
    res.json({ user: await serializeAdminUser(user.id) });
  }),
);

adminRouter.delete(
  "/users/:id",
  asyncHandler(async (req, res) => {
    const admin = (req as AuthedRequest).user;
    const user = await prisma.user.findUnique({ where: { id: routeParam(req.params.id) } });
    if (!user) throw new HttpError(404, "User not found");
    if (user.id === admin.id) {
      throw new HttpError(400, "You cannot delete your own owner account", "ACCOUNT_DELETE_BLOCKED");
    }
    if (user.isAdmin) {
      throw new HttpError(403, "Owner and admin accounts cannot be deleted", "ACCOUNT_DELETE_BLOCKED");
    }
    await assertAccountCanBeDeleted(user);
    const email = user.email;
    await permanentlyDeleteUserAccount(user);
    await writeAuditLog({
      actorId: admin.id,
      action: "delete_user",
      targetType: "user",
      targetId: user.id,
      details: `Permanently deleted account ${email}`,
    });
    res.json({ ok: true, deleted: true });
  }),
);

adminRouter.post(
  "/users/:id/membership/grant",
  asyncHandler(async (req, res) => {
    const admin = (req as AuthedRequest).user;
    const user = await prisma.user.findUnique({ where: { id: routeParam(req.params.id) } });
    if (!user) throw new HttpError(404, "User not found");
    const from = user.membershipExpiresAt && user.membershipExpiresAt.getTime() > Date.now() ? user.membershipExpiresAt : new Date();
    const expires = new Date(from);
    expires.setDate(expires.getDate() + MEMBERSHIP_DAYS);
    const updated = await prisma.user.update({
      where: { id: user.id },
      data: { membershipStatus: "active", membershipExpiresAt: expires, membershipSource: "admin" },
    });
    await writeAuditLog({
      actorId: admin.id,
      action: "grant_membership",
      targetType: "user",
      targetId: user.id,
      details: `Granted or extended membership until ${expires.toISOString()}`,
    });
    res.json({ user: await serializeAdminUser(updated.id) });
  }),
);

async function revokeMembership(adminId: string, userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new HttpError(404, "User not found");
  await prisma.user.update({
    where: { id: user.id },
    data: { membershipStatus: "canceled", membershipExpiresAt: new Date() },
  });
  await prisma.membershipPayment.updateMany({
    where: { userId: user.id, status: "approved" },
    data: { status: "revoked", reviewedAt: new Date() },
  });
  await writeAuditLog({
    actorId: adminId,
    action: "revoke_membership",
    targetType: "user",
    targetId: user.id,
    details: `Revoked membership for ${user.email}`,
  });
}

adminRouter.post(
  "/users/:id/membership/revoke",
  asyncHandler(async (req, res) => {
    const admin = (req as AuthedRequest).user;
    await revokeMembership(admin.id, routeParam(req.params.id));
    res.json({ user: await serializeAdminUser(routeParam(req.params.id)) });
  }),
);

adminRouter.post(
  "/memberships/users/:userId/revoke",
  asyncHandler(async (req, res) => {
    const admin = (req as AuthedRequest).user;
    await revokeMembership(admin.id, routeParam(req.params.userId));
    res.json({ ok: true });
  }),
);

adminRouter.post(
  "/users/:id/verified",
  asyncHandler(async (req, res) => {
    const admin = (req as AuthedRequest).user;
    const user = await prisma.user.findUnique({ where: { id: routeParam(req.params.id) } });
    if (!user) throw new HttpError(404, "User not found");
    const body = z.object({ verified: z.boolean().optional() }).parse(req.body ?? {});
    const verifiedBadge = body.verified ?? !user.verifiedBadge;
    await prisma.user.update({ where: { id: user.id }, data: { verifiedBadge } });
    await writeAuditLog({
      actorId: admin.id,
      action: verifiedBadge ? "grant_verified_badge" : "remove_verified_badge",
      targetType: "user",
      targetId: user.id,
      details: `${verifiedBadge ? "Granted" : "Removed"} Top Bunny / Verified badge for ${user.email}`,
    });
    res.json({ user: await serializeAdminUser(user.id) });
  }),
);

adminRouter.post(
  "/users/:id/background-checked",
  asyncHandler(async (req, res) => {
    const admin = (req as AuthedRequest).user;
    const user = await prisma.user.findUnique({ where: { id: routeParam(req.params.id) } });
    if (!user) throw new HttpError(404, "User not found");
    const body = z.object({ backgroundChecked: z.boolean().optional() }).parse(req.body ?? {});
    const backgroundCheckedBadge = body.backgroundChecked ?? !user.backgroundCheckedBadge;
    await prisma.user.update({
      where: { id: user.id },
      data: {
        backgroundCheckedBadge,
        backgroundCheckStatus: backgroundCheckedBadge ? "clear" : "none",
      },
    });
    await writeAuditLog({
      actorId: admin.id,
      action: backgroundCheckedBadge ? "grant_background_checked_badge" : "remove_background_checked_badge",
      targetType: "user",
      targetId: user.id,
      details: `${backgroundCheckedBadge ? "Granted" : "Removed"} Background Checked badge for ${user.email}`,
    });
    res.json({ user: await serializeAdminUser(user.id) });
  }),
);

adminRouter.post(
  "/users/:id/suspend",
  asyncHandler(async (req, res) => {
    const admin = (req as AuthedRequest).user;
    const user = await prisma.user.findUnique({ where: { id: routeParam(req.params.id) } });
    if (!user) throw new HttpError(404, "User not found");
    if (user.id === admin.id) throw new HttpError(400, "You cannot suspend your own owner account");
    const body = z.object({ reason: z.string().max(240).optional(), durationHours: z.number().positive().max(8760).optional() }).parse(req.body ?? {});
    const durationHours = body.durationHours && body.durationHours > 0 ? body.durationHours : null;
    await prisma.user.update({
      where: { id: user.id },
      data: {
        suspended: true,
        suspendedAt: new Date(),
        suspendedUntil: durationHours ? new Date(Date.now() + durationHours * 60 * 60 * 1000) : null,
        suspendedReason: body.reason?.trim() || "Suspended by owner",
      },
    });
    await writeAuditLog({
      actorId: admin.id,
      action: "suspend_user",
      targetType: "user",
      targetId: user.id,
      details: body.reason?.trim() || `Suspended ${user.email}`,
    });
    res.json({ user: await serializeAdminUser(user.id) });
  }),
);

adminRouter.post(
  "/users/:id/unsuspend",
  asyncHandler(async (req, res) => {
    const admin = (req as AuthedRequest).user;
    const user = await prisma.user.findUnique({ where: { id: routeParam(req.params.id) } });
    if (!user) throw new HttpError(404, "User not found");
    await prisma.user.update({
      where: { id: user.id },
      data: { suspended: false, suspendedAt: null, suspendedUntil: null, suspendedReason: "", banned: false, bannedAt: null, bannedReason: "" },
    });
    await writeAuditLog({
      actorId: admin.id,
      action: "unsuspend_user",
      targetType: "user",
      targetId: user.id,
      details: `Unsuspended ${user.email}`,
    });
    res.json({ user: await serializeAdminUser(user.id) });
  }),
);

adminRouter.post(
  "/users/:id/admin-role",
  asyncHandler(async (req, res) => {
    const admin = (req as AuthedRequest).user;
    const user = await prisma.user.findUnique({ where: { id: routeParam(req.params.id) } });
    if (!user) throw new HttpError(404, "User not found");
    const body = z.object({ isAdmin: z.boolean().optional() }).parse(req.body ?? {});
    const isAdmin = body.isAdmin ?? !user.isAdmin;
    if (user.id === admin.id && !isAdmin) throw new HttpError(400, "You cannot remove your own admin role");
    await prisma.user.update({ where: { id: user.id }, data: { isAdmin } });
    await writeAuditLog({
      actorId: admin.id,
      action: isAdmin ? "grant_admin" : "revoke_admin",
      targetType: "user",
      targetId: user.id,
      details: `${isAdmin ? "Granted" : "Removed"} admin role for ${user.email}`,
    });
    res.json({ user: await serializeAdminUser(user.id) });
  }),
);

adminRouter.get(
  "/members",
  asyncHandler(async (_req, res) => {
    const users = await prisma.user.findMany({
      where: { membershipStatus: "active" },
      orderBy: { name: "asc" },
    });
    res.json({
      members: users.map((user) => ({
        id: user.id,
        name: user.name,
        email: user.email,
        membershipExpiresAt: user.membershipExpiresAt?.toISOString() ?? null,
        membershipSource: user.membershipSource,
      })),
    });
  }),
);

adminRouter.get(
  "/bookings",
  asyncHandler(async (req, res) => {
    const { page, pageSize, skip } = pageParams(req.query as Record<string, unknown>);
    const status = typeof req.query.status === "string" ? req.query.status : "";
    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
    const where = {
      status: status || undefined,
      OR: q
        ? [
            { title: { contains: q } },
            { poster: { name: { contains: q } } },
            { hiredHelper: { name: { contains: q } } },
          ]
        : undefined,
    };
    const [total, jobs] = await Promise.all([
      prisma.job.count({ where }),
      prisma.job.findMany({
        where,
        include: { poster: true, hiredHelper: true, payment: true },
        orderBy: { createdAt: "desc" },
        skip,
        take: pageSize,
      }),
    ]);
    res.json({
      bookings: jobs.map((job) => ({
        id: job.id,
        title: job.title,
        status: job.status,
        amount: job.agreedAmount || job.budgetAmount,
        currency: job.currency,
        hirerName: job.poster.name,
        helperName: job.hiredHelper?.name || "",
        paymentStatus: job.payment?.status || "",
        createdAt: job.createdAt.toISOString(),
      })),
      page,
      pageSize,
      total,
    });
  }),
);

adminRouter.get(
  "/bookings/:id",
  asyncHandler(async (req, res) => {
    const job = await prisma.job.findUnique({ where: { id: routeParam(req.params.id) } });
    if (!job) throw new HttpError(404, "Booking not found");
    res.json({ booking: await serializeAdminBooking(job.id) });
  }),
);

adminRouter.delete(
  "/bookings/:id",
  asyncHandler(async (req, res) => {
    const admin = (req as AuthedRequest).user;
    await permanentlyDeleteJob(admin.id, routeParam(req.params.id));
    res.json({ ok: true, deleted: true });
  }),
);

adminRouter.delete(
  "/jobs/:id",
  asyncHandler(async (req, res) => {
    const admin = (req as AuthedRequest).user;
    await permanentlyDeleteJob(admin.id, routeParam(req.params.id));
    res.json({ ok: true, deleted: true });
  }),
);

adminRouter.delete(
  "/messages/:id",
  asyncHandler(async (req, res) => {
    const admin = (req as AuthedRequest).user;
    await deleteJobMessage(admin.id, routeParam(req.params.id));
    res.json({ ok: true, deleted: true });
  }),
);

adminRouter.delete(
  "/offers/:id",
  asyncHandler(async (req, res) => {
    const admin = (req as AuthedRequest).user;
    await deleteJobOffer(admin.id, routeParam(req.params.id));
    res.json({ ok: true, deleted: true });
  }),
);

adminRouter.post(
  "/bookings/:id/freeze",
  asyncHandler(async (req, res) => {
    const admin = (req as AuthedRequest).user;
    const job = await prisma.job.findUnique({ where: { id: routeParam(req.params.id) }, include: { payment: true } });
    if (!job) throw new HttpError(404, "Booking not found");
    await freezeJobPayment(job.id);
    if (job.status !== "disputed") {
      await prisma.job.update({ where: { id: job.id }, data: { status: "disputed" } });
    }
    await enableLegalHoldForJob(job.id, "Open dispute");
    await writeAuditLog({
      actorId: admin.id,
      action: "freeze_payment",
      targetType: "booking",
      targetId: job.id,
      details: `Froze payment for ${job.title}`,
    });
    res.json({ booking: await serializeAdminBooking(job.id) });
  }),
);

adminRouter.post(
  "/bookings/:id/release",
  asyncHandler(async (req, res) => {
    const admin = (req as AuthedRequest).user;
    const job = await prisma.job.findUnique({ where: { id: routeParam(req.params.id) } });
    if (!job) throw new HttpError(404, "Booking not found");
    await releaseJobPayment(job.id, { allowDisputed: true });
    await prisma.job.update({ where: { id: job.id }, data: { status: "completed" } });
    if (job.status === "disputed") {
      await prisma.dispute.updateMany({
        where: { jobId: job.id, status: "open" },
        data: { status: "resolved", resolution: "release", resolvedAt: new Date(), resolvedById: admin.id },
      });
    }
    await releaseDisputeLegalHolds(job.id);
    await writeAuditLog({
      actorId: admin.id,
      action: "force_release_payment",
      targetType: "booking",
      targetId: job.id,
      details: `Force-released payment for ${job.title}`,
    });
    res.json({ booking: await serializeAdminBooking(job.id) });
  }),
);

adminRouter.post(
  "/bookings/:id/refund",
  asyncHandler(async (req, res) => {
    const admin = (req as AuthedRequest).user;
    const job = await prisma.job.findUnique({ where: { id: routeParam(req.params.id) } });
    if (!job) throw new HttpError(404, "Booking not found");
    await refundJobPayment(job.id);
    await prisma.job.update({ where: { id: job.id }, data: { status: "cancelled", cancelledBy: "admin" } });
    await prisma.dispute.updateMany({
      where: { jobId: job.id, status: "open" },
      data: { status: "resolved", resolution: "full_refund", resolvedAt: new Date(), resolvedById: admin.id },
    });
    await releaseDisputeLegalHolds(job.id);
    await writeAuditLog({
      actorId: admin.id,
      action: "full_refund",
      targetType: "booking",
      targetId: job.id,
      details: `Fully refunded ${job.title}`,
    });
    res.json({ booking: await serializeAdminBooking(job.id) });
  }),
);

adminRouter.post(
  "/bookings/:id/partial-refund",
  asyncHandler(async (req, res) => {
    const admin = (req as AuthedRequest).user;
    const job = await prisma.job.findUnique({ where: { id: routeParam(req.params.id) }, include: { payment: true } });
    if (!job?.payment) throw new HttpError(404, "Booking payment not found");
    const body = z.object({ refundAmount: z.number().positive() }).parse(req.body);
    if (body.refundAmount >= job.payment.amount) throw new HttpError(400, "Partial refund must be less than the held amount");
    await refundJobPayment(job.id, body.refundAmount);
    await releaseJobPayment(job.id, { allowDisputed: true, amount: job.payment.amount - body.refundAmount });
    await prisma.job.update({ where: { id: job.id }, data: { status: "completed" } });
    await prisma.dispute.updateMany({
      where: { jobId: job.id, status: "open" },
      data: { status: "resolved", resolution: "partial_refund", refundAmount: body.refundAmount, resolvedAt: new Date(), resolvedById: admin.id },
    });
    await releaseDisputeLegalHolds(job.id);
    await writeAuditLog({
      actorId: admin.id,
      action: "partial_refund",
      targetType: "booking",
      targetId: job.id,
      details: `Partial refund of ${body.refundAmount} on ${job.title}`,
    });
    res.json({ booking: await serializeAdminBooking(job.id) });
  }),
);

adminRouter.post(
  "/bookings/:id/cancel",
  asyncHandler(async (req, res) => {
    const admin = (req as AuthedRequest).user;
    const job = await prisma.job.findUnique({ where: { id: routeParam(req.params.id) }, include: { payment: true } });
    if (!job) throw new HttpError(404, "Booking not found");
    if (job.payment && !["released", "refunded"].includes(job.payment.status)) {
      await refundJobPayment(job.id);
    }
    await prisma.job.update({ where: { id: job.id }, data: { status: "cancelled", cancelledBy: "admin" } });
    await writeAuditLog({
      actorId: admin.id,
      action: "cancel_booking",
      targetType: "booking",
      targetId: job.id,
      details: `Cancelled ${job.title}`,
    });
    res.json({ booking: await serializeAdminBooking(job.id) });
  }),
);

adminRouter.get(
  "/disputes",
  asyncHandler(async (_req, res) => {
    const disputes = await prisma.dispute.findMany({ orderBy: { createdAt: "desc" } });
    res.json({ disputes: await Promise.all(disputes.map((item) => serializeDispute(item.id))) });
  }),
);

adminRouter.delete(
  "/disputes/:id",
  asyncHandler(async (req, res) => {
    const admin = (req as AuthedRequest).user;
    await deleteDisputeRecord(admin.id, routeParam(req.params.id));
    res.json({ ok: true, deleted: true });
  }),
);

adminRouter.post(
  "/disputes/:id/resolve",
  asyncHandler(async (req, res) => {
    const admin = (req as AuthedRequest).user;
    const dispute = await prisma.dispute.findUnique({
      where: { id: routeParam(req.params.id) },
      include: { job: { include: { payment: true } } },
    });
    if (!dispute) throw new HttpError(404, "Dispute not found");
    if (dispute.status !== "open") throw new HttpError(400, "This dispute is already resolved");
    const body = z
      .object({
        action: z.enum(["release", "partial_refund", "full_refund"]),
        refundAmount: z.number().positive().optional(),
        resolutionNote: z.string().max(800).optional(),
      })
      .parse(req.body);
    const payment = dispute.job.payment;
    if (!payment) throw new HttpError(400, "No payment found for this booking");

    if (body.action === "release") {
      await releaseJobPayment(dispute.jobId, { allowDisputed: true });
      await prisma.job.update({ where: { id: dispute.jobId }, data: { status: "completed" } });
    } else if (body.action === "full_refund") {
      await refundJobPayment(dispute.jobId);
      await prisma.job.update({ where: { id: dispute.jobId }, data: { status: "cancelled", cancelledBy: "admin" } });
    } else {
      const refundAmount = body.refundAmount;
      if (!refundAmount || refundAmount >= payment.amount) {
        throw new HttpError(400, "Partial refund must be less than the held amount");
      }
      await refundJobPayment(dispute.jobId, refundAmount);
      await releaseJobPayment(dispute.jobId, { allowDisputed: true, amount: payment.amount - refundAmount });
      await prisma.job.update({ where: { id: dispute.jobId }, data: { status: "completed" } });
    }

    await prisma.dispute.update({
      where: { id: dispute.id },
      data: {
        status: "resolved",
        resolution: body.action,
        resolutionNote: body.resolutionNote?.trim() || "",
        refundAmount: body.action === "partial_refund" ? body.refundAmount : body.action === "full_refund" ? payment.amount : 0,
        resolvedAt: new Date(),
        resolvedById: admin.id,
      },
    });
    await releaseDisputeLegalHolds(dispute.jobId);
    await writeAuditLog({
      actorId: admin.id,
      action: `resolve_dispute_${body.action}`,
      targetType: "dispute",
      targetId: dispute.id,
      details: body.resolutionNote?.trim() || `${body.action} on ${dispute.job.title}`,
    });
    res.json({ dispute: await serializeDispute(dispute.id) });
  }),
);

adminRouter.get(
  "/moderation/custom-requests",
  asyncHandler(async (req, res) => {
    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
    const jobs = await prisma.job.findMany({
      where: {
        isCustomRequest: true,
        OR: q ? [{ title: { contains: q } }, { description: { contains: q } }, { city: { contains: q } }] : undefined,
      },
      include: { poster: true },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    res.json({
      requests: jobs.map((job) => ({
        id: job.id,
        title: job.title,
        description: job.description,
        status: job.status,
        city: job.city,
        country: job.country,
        hirerName: job.poster.name,
        createdAt: job.createdAt.toISOString(),
      })),
    });
  }),
);

adminRouter.delete(
  "/moderation/custom-requests/:id",
  asyncHandler(async (req, res) => {
    const admin = (req as AuthedRequest).user;
    const job = await prisma.job.findUnique({ where: { id: routeParam(req.params.id) } });
    if (!job || !job.isCustomRequest) throw new HttpError(404, "Custom request not found");
    await permanentlyDeleteJob(admin.id, job.id, {
      action: "delete_custom_request",
      targetType: "custom_request",
      details: `Removed custom request ${job.title}`,
    });
    res.json({ ok: true });
  }),
);

adminRouter.get(
  "/moderation/custom-services",
  asyncHandler(async (req, res) => {
    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
    const services = await prisma.helperService.findMany({
      where: {
        isCustom: true,
        OR: q ? [{ title: { contains: q } }, { description: { contains: q } }, { user: { name: { contains: q } } }] : undefined,
      },
      include: { user: true },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    res.json({
      services: services.map((service) => ({
        id: service.id,
        title: service.title,
        description: service.description,
        categoryGroup: service.categoryGroup,
        rateAmount: service.rateAmount,
        currency: service.currency,
        helperName: service.user.name,
        helperId: service.userId,
      })),
    });
  }),
);

adminRouter.delete(
  "/moderation/custom-services/:id",
  asyncHandler(async (req, res) => {
    const admin = (req as AuthedRequest).user;
    const service = await prisma.helperService.findUnique({ where: { id: routeParam(req.params.id) } });
    if (!service || !service.isCustom) throw new HttpError(404, "Custom service not found");
    await prisma.helperService.delete({ where: { id: service.id } });
    await writeAuditLog({
      actorId: admin.id,
      action: "delete_custom_service",
      targetType: "custom_service",
      targetId: service.id,
      details: `Removed custom service ${service.title}`,
    });
    res.json({ ok: true });
  }),
);

adminRouter.get(
  "/moderation/reviews",
  asyncHandler(async (req, res) => {
    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
    const reviews = await prisma.review.findMany({
      where: q
        ? {
            OR: [
              { comment: { contains: q } },
              { reviewer: { name: { contains: q } } },
              { reviewee: { name: { contains: q } } },
            ],
          }
        : undefined,
      include: { reviewer: true, reviewee: true, job: true },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    res.json({
      reviews: reviews.map((review) => ({
        id: review.id,
        rating: review.rating,
        comment: review.comment,
        jobTitle: review.job.title,
        reviewerName: review.reviewer.name,
        revieweeName: review.reviewee.name,
        revieweeId: review.revieweeId,
        createdAt: review.createdAt.toISOString(),
      })),
    });
  }),
);

adminRouter.delete(
  "/moderation/reviews/:id",
  asyncHandler(async (req, res) => {
    const admin = (req as AuthedRequest).user;
    const review = await prisma.review.findUnique({ where: { id: routeParam(req.params.id) } });
    if (!review) throw new HttpError(404, "Review not found");
    await prisma.review.delete({ where: { id: review.id } });
    const stats = await prisma.review.aggregate({
      where: { revieweeId: review.revieweeId },
      _avg: { rating: true },
      _count: { rating: true },
    });
    await writeAuditLog({
      actorId: admin.id,
      action: "delete_review",
      targetType: "review",
      targetId: review.id,
      details: `Removed review; helper now has ${stats._count.rating} reviews averaging ${stats._avg.rating ?? "n/a"}`,
    });
    res.json({
      ok: true,
      averageRating: stats._count.rating ? Number(stats._avg.rating?.toFixed(2)) : null,
      reviewCount: stats._count.rating,
    });
  }),
);

async function serializeAdminSettings() {
  return {
    membershipPriceCents: await getMembershipPriceCents(),
    signOffWindowHours: await getSignOffWindowHours(),
    allowNewSignups: await getAllowNewSignups(),
    announcementBanner: await getAnnouncementBanner(),
    photoRetentionDays: await getPhotoRetentionDays(),
    maintenanceMode: await getMaintenanceMode(),
    jobsEnabled: await getJobsEnabled(),
    marketplaceEnabled: await getMarketplaceEnabled(),
    datingEnabled: await getDatingEnabled(),
    datingActive: await getDatingActive(),
  };
}

adminRouter.get(
  "/settings",
  asyncHandler(async (_req, res) => {
    await ensurePlatformDefaults();
    res.json({
      settings: await serializeAdminSettings(),
      categories: await listPlatformCategories({ includeHidden: true }),
      ownerPayouts: await listOwnerPayoutState(),
      vault: await vaultSummary(),
    });
  }),
);

adminRouter.put(
  "/settings",
  asyncHandler(async (req, res) => {
    const admin = (req as AuthedRequest).user;
    const body = z
      .object({
        membershipPriceCents: z.number().int().positive().optional(),
        signOffWindowHours: z.number().int().positive().max(720).optional(),
        allowNewSignups: z.boolean().optional(),
        announcementBanner: z.string().max(280).optional(),
        photoRetentionDays: z.number().int().positive().max(36500).optional(),
        maintenanceMode: z.boolean().optional(),
        jobsEnabled: z.boolean().optional(),
        marketplaceEnabled: z.boolean().optional(),
        datingEnabled: z.boolean().optional(),
        datingActive: z.boolean().optional(),
        confirmDatingToggle: z.boolean().optional(),
      })
      .parse(req.body);
    if (body.membershipPriceCents !== undefined && body.membershipPriceCents !== 99) {
      throw new HttpError(400, "Membership stays $0.99/month. Pricing cannot be changed from the Control Center.");
    }
    if (body.datingEnabled !== undefined) {
      const currentDating = await getDatingEnabled();
      if (body.datingEnabled !== currentDating && body.confirmDatingToggle !== true) {
        throw new HttpError(400, "Confirm the Dating visibility change before saving it.");
      }
    }
    if (body.signOffWindowHours) await writeSetting(SETTING_KEYS.signOffWindowHours, String(body.signOffWindowHours));
    if (body.allowNewSignups !== undefined) await writeSetting(SETTING_KEYS.allowNewSignups, body.allowNewSignups ? "true" : "false");
    if (body.announcementBanner !== undefined) await writeSetting(SETTING_KEYS.announcementBanner, body.announcementBanner.trim());
    if (body.photoRetentionDays) await writeSetting(SETTING_KEYS.photoRetentionDays, String(body.photoRetentionDays));
    if (body.maintenanceMode !== undefined) await writeSetting(SETTING_KEYS.maintenanceMode, body.maintenanceMode ? "true" : "false");
    if (body.jobsEnabled !== undefined) await writeSetting(SETTING_KEYS.jobsEnabled, body.jobsEnabled ? "true" : "false");
    if (body.marketplaceEnabled !== undefined) await writeSetting(SETTING_KEYS.marketplaceEnabled, body.marketplaceEnabled ? "true" : "false");
    if (body.datingEnabled !== undefined) await writeSetting(SETTING_KEYS.datingEnabled, body.datingEnabled ? "true" : "false");
    if (body.datingActive !== undefined) await writeSetting(SETTING_KEYS.datingActive, body.datingActive ? "true" : "false");
    await writeAuditLog({
      actorId: admin.id,
      action: "update_settings",
      targetType: "settings",
      details: JSON.stringify(body),
    });
    res.json({
      settings: await serializeAdminSettings(),
    });
  }),
);

adminRouter.post(
  "/categories",
  asyncHandler(async (req, res) => {
    const admin = (req as AuthedRequest).user;
    await ensurePlatformDefaults();
    const body = z
      .object({
        name: z.string().min(2).max(80),
        icon: z.string().max(8).optional(),
        group: z.string().min(2).max(80),
        description: z.string().max(240).optional(),
      })
      .parse(req.body);
    const slug = slugifyCategory(body.name);
    const existing = await prisma.platformCategory.findFirst({ where: { OR: [{ slug }, { name: body.name.trim() }] } });
    if (existing) throw new HttpError(409, "A category with that name already exists");
    const count = await prisma.platformCategory.count();
    const category = await prisma.platformCategory.create({
      data: {
        slug,
        name: body.name.trim(),
        icon: body.icon?.trim() || "⭐",
        group: body.group.trim(),
        description: body.description?.trim() || "",
        active: true,
        sortOrder: count,
      },
    });
    await writeAuditLog({
      actorId: admin.id,
      action: "create_category",
      targetType: "category",
      targetId: category.id,
      details: `Added category ${category.name}`,
    });
    res.status(201).json({ category });
  }),
);

adminRouter.delete(
  "/categories/:id",
  asyncHandler(async (req, res) => {
    const admin = (req as AuthedRequest).user;
    await deletePlatformCategory(admin.id, routeParam(req.params.id));
    res.json({ ok: true, deleted: true });
  }),
);

adminRouter.patch(
  "/categories/:id",
  asyncHandler(async (req, res) => {
    const admin = (req as AuthedRequest).user;
    const category = await prisma.platformCategory.findUnique({ where: { id: routeParam(req.params.id) } });
    if (!category) throw new HttpError(404, "Category not found");
    const body = z.object({ active: z.boolean() }).parse(req.body);
    const updated = await prisma.platformCategory.update({ where: { id: category.id }, data: { active: body.active } });
    await writeAuditLog({
      actorId: admin.id,
      action: body.active ? "show_category" : "hide_category",
      targetType: "category",
      targetId: category.id,
      details: `${body.active ? " showed" : "Hid"} category ${category.name}`.trim(),
    });
    res.json({ category: updated });
  }),
);

adminRouter.get(
  "/owner-banks",
  asyncHandler(async (_req, res) => {
    res.json(await listOwnerPayoutState());
  }),
);

adminRouter.get(
  "/vault",
  asyncHandler(async (_req, res) => {
    res.json({
      vault: await vaultSummary(),
      ledger: await vaultLedger(),
      ownerPayouts: await listOwnerPayoutState(),
    });
  }),
);

adminRouter.post(
  "/vault/hold",
  asyncHandler(async (req, res) => {
    const admin = (req as AuthedRequest).user;
    const body = z.object({ holdPayoutsInVault: z.boolean() }).parse(req.body);
    const ownerPayouts = await setHoldPayoutsInVault(body.holdPayoutsInVault);
    await writeAuditLog({
      actorId: admin.id,
      action: "toggle_hold_payouts_in_vault",
      targetType: "vault",
      details: body.holdPayoutsInVault
        ? "Held membership payouts in the Treasury Vault"
        : "Released Treasury Vault hold and allowed bank withdrawals",
    });
    res.json({ vault: ownerPayouts.vault, ownerPayouts });
  }),
);

adminRouter.post(
  "/vault/withdraw",
  asyncHandler(async (req, res) => {
    const admin = (req as AuthedRequest).user;
    const body = z.object({ amount: z.number().positive().optional() }).parse(req.body ?? {});
    const payout = await transferMembershipRevenueToPrimary(body.amount);
    await writeAuditLog({
      actorId: admin.id,
      action: "withdraw_vault_to_bank",
      targetType: "owner_payout",
      targetId: payout.id,
      details: `Withdrew ${payout.amount.toFixed(2)} ${payout.currency} from the Treasury Vault to ${payout.bankName} •••• ${payout.last4}`,
    });
    res.status(201).json({ payout, vault: (await listOwnerPayoutState()).vault, ownerPayouts: await listOwnerPayoutState() });
  }),
);

adminRouter.post(
  "/owner-banks",
  asyncHandler(async (req, res) => {
    const admin = (req as AuthedRequest).user;
    try {
      assertNoRawBankNumbers(req.body);
    } catch {
      throw new HttpError(400, "Enter only bank name, holder name, country, account type, and last 4 digits");
    }
    const body = z
      .object({
        bankName: z.string().min(2).max(80),
        holderName: z.string().min(2).max(80),
        country: z.string().length(2).refine((code) => isSupportedCountry(code), "Unknown country").optional(),
        currency: z.string().length(3).optional(),
        accountType: z.enum(["checking", "savings"]).optional(),
        last4: z.string().regex(/^\d{4}$/, "Last 4 digits must be exactly 4 numbers"),
        rail: z.enum(["ach", "sort_code", "sepa", "eft", "other"]).optional(),
      })
      .parse(req.body);
    const bank = await addDemoOwnerBank(body);
    await writeAuditLog({
      actorId: admin.id,
      action: "add_owner_bank",
      targetType: "owner_bank",
      targetId: bank.id,
      details: `Linked ${bank.bankName} •••• ${bank.last4} for ${bank.holderName}`,
    });
    res.status(201).json({ bank, ownerPayouts: await listOwnerPayoutState() });
  }),
);

adminRouter.post(
  "/owner-banks/stripe",
  asyncHandler(async (req, res) => {
    const admin = (req as AuthedRequest).user;
    const url = stripePayoutDashboardUrl();
    await writeAuditLog({
      actorId: admin.id,
      action: "open_stripe_owner_bank_setup",
      targetType: "owner_bank",
      details: "Opened Stripe Dashboard payout bank setup",
    });
    res.json({ url });
  }),
);

adminRouter.post(
  "/owner-banks/stripe/refresh",
  asyncHandler(async (req, res) => {
    const admin = (req as AuthedRequest).user;
    const ownerPayouts = await refreshStripeOwnerBanks();
    await writeAuditLog({
      actorId: admin.id,
      action: "refresh_stripe_owner_banks",
      targetType: "owner_bank",
      details: `Synced ${ownerPayouts.banks.length} Stripe payout bank accounts`,
    });
    res.json(ownerPayouts);
  }),
);

adminRouter.post(
  "/owner-banks/:id/primary",
  asyncHandler(async (req, res) => {
    const admin = (req as AuthedRequest).user;
    const bank = await setPrimaryOwnerBank(routeParam(req.params.id));
    await writeAuditLog({
      actorId: admin.id,
      action: "set_primary_owner_bank",
      targetType: "owner_bank",
      targetId: bank.id,
      details: `Set ${bank.bankName} •••• ${bank.last4} as primary owner payout bank`,
    });
    res.json({ bank, ownerPayouts: await listOwnerPayoutState() });
  }),
);

adminRouter.delete(
  "/owner-banks/:id",
  asyncHandler(async (req, res) => {
    const admin = (req as AuthedRequest).user;
    const id = routeParam(req.params.id);
    await removeOwnerBank(id);
    await writeAuditLog({
      actorId: admin.id,
      action: "remove_owner_bank",
      targetType: "owner_bank",
      targetId: id,
      details: "Removed owner payout bank account",
    });
    res.json({ ok: true, ownerPayouts: await listOwnerPayoutState() });
  }),
);

adminRouter.post(
  "/owner-payouts",
  asyncHandler(async (req, res) => {
    const admin = (req as AuthedRequest).user;
    const body = z.object({ amount: z.number().positive().optional() }).parse(req.body ?? {});
    const payout = await transferMembershipRevenueToPrimary(body.amount);
    await writeAuditLog({
      actorId: admin.id,
      action: "withdraw_vault_to_bank",
      targetType: "owner_payout",
      targetId: payout.id,
      details: `Withdrew ${payout.amount.toFixed(2)} ${payout.currency} from the Treasury Vault to ${payout.bankName} •••• ${payout.last4}`,
    });
    res.status(201).json({ payout, ownerPayouts: await listOwnerPayoutState() });
  }),
);

async function serializeAdminPhoto(photoId: string) {
  const photo = await prisma.jobPhoto.findUniqueOrThrow({
    where: { id: photoId },
    include: {
      uploadedBy: true,
      job: { include: { payment: true, poster: true, hiredHelper: true } },
    },
  });
  return {
    ...serializePhoto(photo),
    kindLabel: photoKindLabel(photo.kind),
    uploadedBy: { id: photo.uploadedBy.id, name: photo.uploadedBy.name, email: photo.uploadedBy.email },
    job: {
      id: photo.job.id,
      title: photo.job.title,
      status: photo.job.status,
      hirerName: photo.job.poster.name,
      helperName: photo.job.hiredHelper?.name || "",
    },
    paymentStatus: photo.job.payment?.status || "",
    retentionExpiresAt: photoRetentionDate(photo, await getPhotoRetentionDays()).toISOString(),
    legalHold: photo.legalHold,
    legalHoldReason: photo.legalHoldReason,
    hiddenFromUsers: photo.hiddenFromUsers,
    pastRetention: photoRetentionDate(photo, await getPhotoRetentionDays()).getTime() < Date.now(),
  };
}

adminRouter.get(
  "/photos",
  asyncHandler(async (req, res) => {
    await backfillPhotoRetention();
    const { page, pageSize, skip } = pageParams(req.query as Record<string, unknown>);
    const kind = typeof req.query.kind === "string" ? req.query.kind : "";
    const filter = typeof req.query.filter === "string" ? req.query.filter : kind;
    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
    const now = new Date();
    const where = {
      ...(filter === "completion" || filter === "dispute" ? { kind: filter } : {}),
      ...(filter === "legal_hold" ? { legalHold: true } : {}),
      ...(filter === "past_retention" ? { retentionExpiresAt: { lt: now } } : {}),
      ...(q
        ? {
            OR: [
              { job: { title: { contains: q } } },
              { uploadedBy: { name: { contains: q } } },
              { uploadedBy: { email: { contains: q } } },
            ],
          }
        : {}),
    };
    const [total, photos] = await Promise.all([
      prisma.jobPhoto.count({ where }),
      prisma.jobPhoto.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip,
        take: pageSize,
      }),
    ]);
    res.json({
      photos: await Promise.all(photos.map((photo) => serializeAdminPhoto(photo.id))),
      page,
      pageSize,
      total,
    });
  }),
);

adminRouter.post(
  "/photos/purge-expired",
  asyncHandler(async (req, res) => {
    const admin = (req as AuthedRequest).user;
    await backfillPhotoRetention();
    const now = new Date();
    const expired = await prisma.jobPhoto.findMany({
      where: { retentionExpiresAt: { lt: now } },
      include: { job: true, uploadedBy: true },
    });
    const held = expired.filter((photo) => photo.legalHold);
    const purgeable = expired.filter((photo) => !photo.legalHold);
    for (const photo of purgeable) {
      await removePhotoFile(photo.filePath);
      await prisma.jobPhoto.delete({ where: { id: photo.id } });
      await writeAuditLog({
        actorId: admin.id,
        action: "purge_expired_photo",
        targetType: "photo",
        targetId: photo.id,
        details: `Purged expired ${photoKindLabel(photo.kind)} uploaded by ${photo.uploadedBy.name} for ${photo.job.title}`,
      });
    }
    if (held.length) {
      await writeAuditLog({
        actorId: admin.id,
        action: "purge_expired_photos_skipped_legal_hold",
        targetType: "photo",
        details: `Skipped ${held.length} expired photo${held.length === 1 ? "" : "s"} because legal hold is active`,
      });
    }
    res.json({
      purged: purgeable.length,
      skippedLegalHold: held.length,
      skippedUnexpired: await prisma.jobPhoto.count({
        where: { OR: [{ retentionExpiresAt: null }, { retentionExpiresAt: { gte: now } }] },
      }),
    });
  }),
);

adminRouter.post(
  "/photos/:id/purge",
  asyncHandler(async (req, res) => {
    const admin = (req as AuthedRequest).user;
    const photo = await prisma.jobPhoto.findUnique({
      where: { id: routeParam(req.params.id) },
      include: { job: true, uploadedBy: true },
    });
    if (!photo) throw new HttpError(404, "Photo not found");
    const expiresAt = photoRetentionDate(photo, await getPhotoRetentionDays());
    if (photo.legalHold) {
      throw new HttpError(409, "This photo is on legal hold and cannot be purged");
    }
    if (expiresAt.getTime() >= Date.now()) {
      throw new HttpError(409, "This photo is still inside the retention window and cannot be purged");
    }
    await removePhotoFile(photo.filePath);
    await prisma.jobPhoto.delete({ where: { id: photo.id } });
    await writeAuditLog({
      actorId: admin.id,
      action: "purge_expired_photo",
      targetType: "photo",
      targetId: photo.id,
      details: `Purged expired ${photoKindLabel(photo.kind)} uploaded by ${photo.uploadedBy.name} for ${photo.job.title}`,
    });
    res.json({ ok: true });
  }),
);

adminRouter.delete(
  "/photos/:id/permanent",
  asyncHandler(async (req, res) => {
    const admin = (req as AuthedRequest).user;
    await permanentlyDeleteJobPhoto(admin.id, routeParam(req.params.id));
    res.json({ ok: true, deleted: true });
  }),
);

adminRouter.delete(
  "/photos/:id",
  asyncHandler(async (req, res) => {
    const admin = (req as AuthedRequest).user;
    const photo = await prisma.jobPhoto.findUnique({
      where: { id: routeParam(req.params.id) },
      include: { job: true, uploadedBy: true },
    });
    if (!photo) throw new HttpError(404, "Photo not found");
    await prisma.jobPhoto.update({
      where: { id: photo.id },
      data: { hiddenFromUsers: true },
    });
    await writeAuditLog({
      actorId: admin.id,
      action: "hide_photo",
      targetType: "photo",
      targetId: photo.id,
      details: `Hid ${photoKindLabel(photo.kind)} from users while keeping it for legal retention: ${photo.job.title}`,
    });
    res.json({ ok: true, photo: await serializeAdminPhoto(photo.id) });
  }),
);

adminRouter.post(
  "/photos/:id/legal-hold",
  asyncHandler(async (req, res) => {
    const admin = (req as AuthedRequest).user;
    const photo = await prisma.jobPhoto.findUnique({
      where: { id: routeParam(req.params.id) },
      include: { job: true },
    });
    if (!photo) throw new HttpError(404, "Photo not found");
    const body = z
      .object({
        legalHold: z.boolean(),
        reason: z.string().max(240).optional(),
      })
      .parse(req.body ?? {});
    await prisma.jobPhoto.update({
      where: { id: photo.id },
      data: {
        legalHold: body.legalHold,
        legalHoldManual: true,
        legalHoldReason: body.legalHold ? body.reason?.trim() || photo.legalHoldReason || "Legal hold" : "",
      },
    });
    await writeAuditLog({
      actorId: admin.id,
      action: body.legalHold ? "enable_photo_legal_hold" : "release_photo_legal_hold",
      targetType: "photo",
      targetId: photo.id,
      details: `${body.legalHold ? "Enabled" : "Released"} legal hold on ${photo.job.title}${body.reason ? `: ${body.reason.trim()}` : ""}`,
    });
    res.json({ photo: await serializeAdminPhoto(photo.id) });
  }),
);

adminRouter.post(
  "/photos/:id/release",
  asyncHandler(async (req, res) => {
    const admin = (req as AuthedRequest).user;
    const photo = await prisma.jobPhoto.findUnique({
      where: { id: routeParam(req.params.id) },
      include: { job: true },
    });
    if (!photo) throw new HttpError(404, "Photo not found");
    await releaseJobPayment(photo.jobId, { allowDisputed: true });
    await prisma.job.update({ where: { id: photo.jobId }, data: { status: "completed" } });
    if (photo.job.status === "disputed") {
      await prisma.dispute.updateMany({
        where: { jobId: photo.jobId, status: "open" },
        data: { status: "resolved", resolution: "release", resolvedAt: new Date(), resolvedById: admin.id },
      });
    }
    await releaseDisputeLegalHolds(photo.jobId);
    await writeAuditLog({
      actorId: admin.id,
      action: "approve_release_from_photo",
      targetType: "photo",
      targetId: photo.id,
      details: `Approved and released payment for ${photo.job.title} from photo review`,
    });
    res.json({ photo: await serializeAdminPhoto(photo.id), booking: await serializeAdminBooking(photo.jobId) });
  }),
);

adminRouter.post(
  "/photos/:id/freeze",
  asyncHandler(async (req, res) => {
    const admin = (req as AuthedRequest).user;
    const photo = await prisma.jobPhoto.findUnique({
      where: { id: routeParam(req.params.id) },
      include: { job: true },
    });
    if (!photo) throw new HttpError(404, "Photo not found");
    await freezeJobPayment(photo.jobId);
    if (photo.job.status !== "disputed") {
      await prisma.job.update({ where: { id: photo.jobId }, data: { status: "disputed" } });
    }
    await enableLegalHoldForJob(photo.jobId, "Open dispute");
    await writeAuditLog({
      actorId: admin.id,
      action: "freeze_payment_from_photo",
      targetType: "photo",
      targetId: photo.id,
      details: `Froze payment for ${photo.job.title} from photo review`,
    });
    res.json({ photo: await serializeAdminPhoto(photo.id), booking: await serializeAdminBooking(photo.jobId) });
  }),
);

adminRouter.get(
  "/escalations",
  asyncHandler(async (req, res) => {
    const query = req.query as Record<string, unknown>;
    res.json(
      await listOpsEscalations({
        status: typeof query.status === "string" ? query.status : undefined,
        needsOwner: typeof query.needsOwner === "string" ? query.needsOwner : undefined,
      }),
    );
  }),
);

adminRouter.patch(
  "/escalations/:id",
  asyncHandler(async (req, res) => {
    const admin = (req as AuthedRequest).user;
    const body = z
      .object({
        status: z.enum(OPS_STATUSES).optional(),
        resolutionNote: z.string().trim().max(2000).optional(),
      })
      .parse(req.body ?? {});
    if (!body.status && body.resolutionNote === undefined) {
      throw new HttpError(400, "Choose a status or add a resolution note");
    }
    const updated = await updateOpsEscalation(routeParam(req.params.id), body);
    if (!updated) throw new HttpError(404, "Escalation not found");
    await writeAuditLog({
      actorId: admin.id,
      action: "update_ops_escalation",
      targetType: "ops_escalation",
      targetId: updated.id,
      details: `Updated Bunny Desk escalation ${updated.id} to ${updated.status}`,
    });
    res.json({ escalation: updated });
  }),
);

adminRouter.post(
  "/escalations/:id/reply",
  asyncHandler(async (req, res) => {
    const admin = (req as AuthedRequest).user;
    const body = z
      .object({
        message: z.string().trim().min(1, "Enter a reply").max(4000),
        status: z.enum(OPS_STATUSES).optional(),
      })
      .parse(req.body ?? {});
    const updated = await replyOpsEscalation(routeParam(req.params.id), body);
    if (!updated) throw new HttpError(404, "Escalation not found");
    await writeAuditLog({
      actorId: admin.id,
      action: "reply_ops_escalation",
      targetType: "ops_escalation",
      targetId: updated.id,
      details: `Replied to Bunny Desk escalation ${updated.id} (${updated.status})`,
    });
    res.json({ escalation: updated });
  }),
);

adminRouter.post(
  "/broadcast",
  asyncHandler(async (req, res) => {
    const admin = (req as AuthedRequest).user;
    const body = z
      .object({
        audience: z.enum(["all_users", "active_members"]),
        subject: z.string().trim().min(1).max(160),
        message: z.string().trim().min(1).max(4000),
        dryRun: z.boolean().optional(),
      })
      .parse(req.body ?? {});
    const result = await sendOwnerBroadcast({
      audience: body.audience,
      subject: body.subject,
      message: body.message,
      dryRun: Boolean(body.dryRun),
    });
    if (!body.dryRun) {
      await writeAuditLog({
        actorId: admin.id,
        action: "owner_broadcast",
        targetType: "broadcast",
        details: JSON.stringify({
          audience: body.audience,
          subject: body.subject,
          recipientCount: result.recipientCount,
          sentCount: result.sentCount,
        }),
      });
    }
    if (body.dryRun) {
      res.json({ recipientCount: result.recipientCount });
      return;
    }
    res.json({ sentCount: result.sentCount, recipientCount: result.recipientCount });
  }),
);

adminRouter.post(
  "/assistant",
  asyncHandler(async (req, res) => {
    const body = z
      .object({
        helper: z.enum(OWNER_HELPERS).optional(),
        message: z.string().trim().min(1).max(2000),
        action: z.string().trim().max(80).optional(),
        params: z.record(z.string(), z.unknown()).optional(),
      })
      .parse(req.body ?? {});
    res.json(await runOwnerAssistant(body));
  }),
);

adminRouter.post(
  "/assistant/execute",
  asyncHandler(async (req, res) => {
    const admin = (req as AuthedRequest).user;
    const body = z
      .object({
        action: z.string().trim().min(1).max(80),
        params: z.record(z.string(), z.unknown()).optional(),
      })
      .parse(req.body ?? {});
    const result = await executeOwnerWrite({
      adminId: admin.id,
      action: body.action,
      params: body.params || {},
    });
    res.json({ ok: true, result });
  }),
);

adminRouter.get(
  "/verifications",
  asyncHandler(async (req, res) => {
    const status = typeof req.query.status === "string" ? req.query.status : "";
    res.json(await listAdminVerifications(status || undefined));
  }),
);

adminRouter.get(
  "/verifications/:id/selfie",
  asyncHandler(async (req, res) => {
    const photo = await readVerificationSelfie(routeParam(req.params.id));
    res.setHeader("Content-Type", photo.mimeType);
    res.setHeader("Cache-Control", "private, max-age=60");
    res.send(photo.buffer);
  }),
);

adminRouter.post(
  "/verifications/:id/approve",
  asyncHandler(async (req, res) => {
    const admin = (req as AuthedRequest).user;
    const submission = await approveVerificationSubmission({
      submissionId: routeParam(req.params.id),
      admin,
    });
    res.json({ submission });
  }),
);

adminRouter.post(
  "/verifications/:id/reject",
  asyncHandler(async (req, res) => {
    const admin = (req as AuthedRequest).user;
    const body = z.object({ reason: z.string().trim().max(500).optional() }).parse(req.body ?? {});
    const submission = await rejectVerificationSubmission({
      submissionId: routeParam(req.params.id),
      admin,
      reason: body.reason,
    });
    res.json({ submission });
  }),
);

adminRouter.get(
  "/audit",
  asyncHandler(async (req, res) => {
    const { page, pageSize, skip } = pageParams(req.query as Record<string, unknown>);
    const [total, logs] = await Promise.all([
      prisma.adminAuditLog.count(),
      prisma.adminAuditLog.findMany({
        include: { actor: true },
        orderBy: { createdAt: "desc" },
        skip,
        take: pageSize,
      }),
    ]);
    res.json({ logs: logs.map(serializeAuditLog), page, pageSize, total });
  }),
);

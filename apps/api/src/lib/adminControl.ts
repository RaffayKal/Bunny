import type { User } from "@prisma/client";
import { MEMBERSHIP_DAYS } from "@bunny/shared";
import { prisma } from "../db.js";
import { writeAuditLog } from "./audit.js";
import { assertAccountCanBeDeleted, permanentlyDeleteUserAccount } from "./accountDeletion.js";
import { hideDatingProfile, resolveDatingReport, resolveMarketplaceReport, setMarketplaceListingStatus } from "./adminCommunity.js";
import { isAccountRestricted } from "./enforcement.js";
import { HttpError } from "./http.js";
import { refundJobPayment } from "./payments.js";
import { refundMarketplacePayment } from "./marketplacePayments.js";
import { issueAuthToken } from "./tokens.js";
import { sendEmail } from "./email.js";
import { env } from "../env.js";
import { isMembershipActive, reliabilityStats } from "./users.js";
import { REPORT_STATUSES } from "./reports.js";

const PROTECTED_SELF_ACTIONS = "You cannot take this action on your own owner account";

function requireReason(reason: string | undefined, label = "Enter a reason") {
  const value = reason?.trim() || "";
  if (value.length < 3) throw new HttpError(400, label);
  return value.slice(0, 500);
}

async function loadTargetUser(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new HttpError(404, "User not found");
  return user;
}

function assertMutableMember(admin: User, user: User) {
  if (user.id === admin.id) throw new HttpError(400, PROTECTED_SELF_ACTIONS);
  if (user.isAdmin) throw new HttpError(403, "Owner and admin accounts cannot be restricted from the Control Center");
  if (/^tester(0[1-9]|1[0-5])@playbunny\.app$/i.test(user.email)) {
    throw new HttpError(403, "Play tester accounts cannot be changed from the Control Center");
  }
}

export async function serializeControlUser(userId: string) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  const stats = await reliabilityStats(user);
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    country: user.country,
    city: user.city,
    postalCode: user.postalCode,
    bio: user.bio,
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
    verifiedBadge: user.verifiedBadge,
    backgroundCheckedBadge: user.backgroundCheckedBadge,
    emailVerified: user.emailVerified,
    suspended: user.suspended,
    suspendedAt: user.suspendedAt?.toISOString() ?? null,
    suspendedUntil: user.suspendedUntil?.toISOString() ?? null,
    suspendedReason: user.suspendedReason,
    banned: user.banned,
    bannedAt: user.bannedAt?.toISOString() ?? null,
    bannedReason: user.bannedReason,
    warningCount: user.warningCount,
    restricted: isAccountRestricted(user),
    payoutAccountStatus: user.payoutAccountStatus,
    createdAt: user.createdAt.toISOString(),
  };
}

export async function getMemberDossier(userId: string) {
  const user = await loadTargetUser(userId);
  const [
    services,
    jobsPosted,
    jobsHired,
    bookings,
    listings,
    ordersBought,
    ordersSold,
    payments,
    membershipPayments,
    reportsFiled,
    reportsAgainst,
    datingReportsFiled,
    datingReportsAgainst,
    marketplaceReports,
    warnings,
    notes,
    audit,
  ] = await Promise.all([
    prisma.helperService.findMany({ where: { userId }, orderBy: { createdAt: "desc" } }),
    prisma.job.findMany({ where: { posterId: userId }, orderBy: { createdAt: "desc" }, take: 40 }),
    prisma.job.findMany({ where: { hiredHelperId: userId }, orderBy: { createdAt: "desc" }, take: 40 }),
    prisma.job.findMany({
      where: { hiredHelperId: { not: null }, OR: [{ posterId: userId }, { hiredHelperId: userId }] },
      orderBy: { createdAt: "desc" },
      take: 40,
    }),
    prisma.marketplaceListing.findMany({ where: { sellerId: userId }, orderBy: { createdAt: "desc" }, take: 40 }),
    prisma.marketplaceOrder.findMany({ where: { buyerId: userId }, include: { listing: true }, orderBy: { createdAt: "desc" }, take: 40 }),
    prisma.marketplaceOrder.findMany({ where: { sellerId: userId }, include: { listing: true }, orderBy: { createdAt: "desc" }, take: 40 }),
    prisma.jobPayment.findMany({
      where: { OR: [{ hirerId: userId }, { workerId: userId }] },
      include: { job: true },
      orderBy: { createdAt: "desc" },
      take: 40,
    }),
    prisma.membershipPayment.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, take: 20 }),
    prisma.platformReport.findMany({ where: { reporterId: userId }, orderBy: { createdAt: "desc" }, take: 20 }),
    prisma.platformReport.findMany({ where: { reportedUserId: userId }, orderBy: { createdAt: "desc" }, take: 20 }),
    prisma.datingReport.findMany({ where: { reporterId: userId }, orderBy: { createdAt: "desc" }, take: 20 }),
    prisma.datingReport.findMany({ where: { reportedId: userId }, orderBy: { createdAt: "desc" }, take: 20 }),
    prisma.marketplaceReport.findMany({ where: { reporterId: userId }, orderBy: { createdAt: "desc" }, take: 20 }),
    prisma.userWarning.findMany({ where: { userId }, include: { actor: true }, orderBy: { createdAt: "desc" } }),
    prisma.adminNote.findMany({ where: { targetType: "user", targetId: userId }, include: { author: true }, orderBy: { createdAt: "desc" } }),
    prisma.adminAuditLog.findMany({ where: { targetId: userId }, include: { actor: true }, orderBy: { createdAt: "desc" }, take: 40 }),
  ]);

  return {
    user: await serializeControlUser(user.id),
    services: services.map((service) => ({
      id: service.id,
      title: service.title || service.category,
      category: service.category,
      hidden: service.hidden,
      rateAmount: service.rateAmount,
      currency: service.currency,
      isCustom: service.isCustom,
    })),
    jobsPosted: jobsPosted.map((job) => ({ id: job.id, title: job.title, status: job.status, hiddenFromPublic: job.hiddenFromPublic })),
    jobsHired: jobsHired.map((job) => ({ id: job.id, title: job.title, status: job.status })),
    bookings: bookings.map((job) => ({ id: job.id, title: job.title, status: job.status })),
    listings: listings.map((listing) => ({ id: listing.id, title: listing.title, status: listing.status })),
    orders: [...ordersBought, ...ordersSold].map((order) => ({
      id: order.id,
      listingTitle: order.listing.title,
      status: order.status,
      amountCents: order.amountCents,
    })),
    payments: payments.map((payment) => ({
      id: payment.id,
      jobTitle: payment.job.title,
      amount: payment.amount,
      status: payment.status,
      currency: payment.currency,
    })),
    membershipPayments: membershipPayments.map((payment) => ({
      id: payment.id,
      amount: payment.amount,
      status: payment.status,
      createdAt: payment.createdAt.toISOString(),
    })),
    reportsFiled: reportsFiled.map(serializePlatformReportRow),
    reportsAgainst: reportsAgainst.map(serializePlatformReportRow),
    datingReportsFiled: datingReportsFiled.map((report) => ({ id: report.id, reason: report.reason, status: report.status })),
    datingReportsAgainst: datingReportsAgainst.map((report) => ({ id: report.id, reason: report.reason, status: report.status })),
    marketplaceReports: marketplaceReports.map((report) => ({ id: report.id, reason: report.reason, status: report.status })),
    warnings: warnings.map((warning) => ({
      id: warning.id,
      reason: warning.reason,
      actorName: warning.actor.name,
      createdAt: warning.createdAt.toISOString(),
    })),
    notes: notes.map((note) => ({
      id: note.id,
      body: note.body,
      authorName: note.author.name,
      createdAt: note.createdAt.toISOString(),
    })),
    audit: audit.map((log) => ({
      id: log.id,
      action: log.action,
      details: log.details,
      actorName: log.actor.name,
      createdAt: log.createdAt.toISOString(),
    })),
    sessions: { tokenVersion: user.tokenVersion },
  };
}

function serializePlatformReportRow(report: {
  id: string;
  targetType: string;
  targetId: string;
  reason: string;
  status: string;
  severity: string;
  createdAt: Date;
}) {
  return {
    id: report.id,
    targetType: report.targetType,
    targetId: report.targetId,
    reason: report.reason,
    status: report.status,
    severity: report.severity,
    createdAt: report.createdAt.toISOString(),
  };
}

export async function warnUser(opts: { admin: User; userId: string; reason: string; reportId?: string }) {
  const user = await loadTargetUser(opts.userId);
  assertMutableMember(opts.admin, user);
  const reason = requireReason(opts.reason, "Enter a warning reason");
  await prisma.userWarning.create({
    data: { userId: user.id, actorId: opts.admin.id, reason, reportId: opts.reportId || "" },
  });
  await prisma.user.update({ where: { id: user.id }, data: { warningCount: { increment: 1 } } });
  await writeAuditLog({
    actorId: opts.admin.id,
    action: "warn_user",
    targetType: "user",
    targetId: user.id,
    details: reason,
  });
  return serializeControlUser(user.id);
}

export async function suspendUser(opts: {
  admin: User;
  userId: string;
  reason: string;
  durationHours?: number | null;
}) {
  const user = await loadTargetUser(opts.userId);
  assertMutableMember(opts.admin, user);
  const reason = requireReason(opts.reason, "Enter a suspension reason");
  const durationHours = opts.durationHours && opts.durationHours > 0 ? Math.min(opts.durationHours, 24 * 365) : null;
  const suspendedUntil = durationHours ? new Date(Date.now() + durationHours * 60 * 60 * 1000) : null;
  await prisma.user.update({
    where: { id: user.id },
    data: {
      suspended: true,
      suspendedAt: new Date(),
      suspendedUntil,
      suspendedReason: reason,
    },
  });
  await writeAuditLog({
    actorId: opts.admin.id,
    action: "suspend_user",
    targetType: "user",
    targetId: user.id,
    details: durationHours ? `${reason} (${durationHours}h)` : reason,
  });
  return serializeControlUser(user.id);
}

export async function unsuspendUser(opts: { admin: User; userId: string; reason?: string }) {
  const user = await loadTargetUser(opts.userId);
  await prisma.user.update({
    where: { id: user.id },
    data: { suspended: false, suspendedAt: null, suspendedUntil: null, suspendedReason: "" },
  });
  await writeAuditLog({
    actorId: opts.admin.id,
    action: "unsuspend_user",
    targetType: "user",
    targetId: user.id,
    details: opts.reason?.trim() || `Unsuspended ${user.email}`,
  });
  return serializeControlUser(user.id);
}

export async function banUser(opts: { admin: User; userId: string; reason: string }) {
  const user = await loadTargetUser(opts.userId);
  assertMutableMember(opts.admin, user);
  const reason = requireReason(opts.reason, "Enter a ban reason");
  await prisma.user.update({
    where: { id: user.id },
    data: {
      banned: true,
      bannedAt: new Date(),
      bannedReason: reason,
      suspended: true,
      suspendedAt: new Date(),
      suspendedUntil: null,
      suspendedReason: reason,
    },
  });
  await writeAuditLog({
    actorId: opts.admin.id,
    action: "ban_user",
    targetType: "user",
    targetId: user.id,
    details: reason,
  });
  return serializeControlUser(user.id);
}

export async function unbanUser(opts: { admin: User; userId: string; reason?: string }) {
  const user = await loadTargetUser(opts.userId);
  await prisma.user.update({
    where: { id: user.id },
    data: {
      banned: false,
      bannedAt: null,
      bannedReason: "",
      suspended: false,
      suspendedAt: null,
      suspendedUntil: null,
      suspendedReason: "",
    },
  });
  await writeAuditLog({
    actorId: opts.admin.id,
    action: "unban_user",
    targetType: "user",
    targetId: user.id,
    details: opts.reason?.trim() || `Unbanned ${user.email}`,
  });
  return serializeControlUser(user.id);
}

export async function forceLogoutUser(opts: { admin: User; userId: string; reason: string }) {
  const user = await loadTargetUser(opts.userId);
  assertMutableMember(opts.admin, user);
  const reason = requireReason(opts.reason, "Enter a reason for signing this member out");
  await prisma.user.update({ where: { id: user.id }, data: { tokenVersion: { increment: 1 } } });
  await prisma.authToken.updateMany({
    where: { userId: user.id, usedAt: null },
    data: { usedAt: new Date() },
  });
  await writeAuditLog({
    actorId: opts.admin.id,
    action: "force_logout",
    targetType: "user",
    targetId: user.id,
    details: reason,
  });
  return serializeControlUser(user.id);
}

export async function verifyUserEmail(opts: { admin: User; userId: string }) {
  const user = await loadTargetUser(opts.userId);
  await prisma.user.update({
    where: { id: user.id },
    data: { emailVerified: true, emailVerifiedAt: new Date() },
  });
  await writeAuditLog({
    actorId: opts.admin.id,
    action: "verify_email",
    targetType: "user",
    targetId: user.id,
    details: `Marked ${user.email} as verified`,
  });
  return serializeControlUser(user.id);
}

export async function sendUserPasswordReset(opts: { admin: User; userId: string }) {
  const user = await loadTargetUser(opts.userId);
  const token = await issueAuthToken(user.id, "password_reset", 1);
  const link = `${env.appUrl}/reset-password?token=${token}`;
  await sendEmail({
    to: user.email,
    subject: "Reset your Bunny password",
    text: `Hi ${user.name},\n\nThe Bunny owner sent a password reset link:\n${link}\n\nThis link expires in 1 hour and can be used once.`,
  });
  await writeAuditLog({
    actorId: opts.admin.id,
    action: "send_password_reset",
    targetType: "user",
    targetId: user.id,
    details: `Sent password reset to ${user.email}`,
  });
  return { ok: true };
}

export async function editUserProfile(opts: {
  admin: User;
  userId: string;
  patch: { name?: string; city?: string; country?: string; postalCode?: string; bio?: string; offerServices?: boolean };
}) {
  const user = await loadTargetUser(opts.userId);
  const updated = await prisma.user.update({
    where: { id: user.id },
    data: {
      name: opts.patch.name?.trim() || undefined,
      city: opts.patch.city?.trim(),
      country: opts.patch.country?.trim().toUpperCase(),
      postalCode: opts.patch.postalCode?.trim(),
      bio: opts.patch.bio?.trim(),
      offerServices: opts.patch.offerServices,
    },
  });
  await writeAuditLog({
    actorId: opts.admin.id,
    action: "edit_user_profile",
    targetType: "user",
    targetId: user.id,
    details: `Updated profile fields for ${updated.email}`,
  });
  return serializeControlUser(user.id);
}

export async function deleteMemberAccount(opts: { admin: User; userId: string; reason: string; confirm: string }) {
  if (opts.confirm !== "DELETE") throw new HttpError(400, "Type DELETE to confirm permanent account deletion");
  const reason = requireReason(opts.reason, "Enter a deletion reason");
  const user = await loadTargetUser(opts.userId);
  assertMutableMember(opts.admin, user);
  await assertAccountCanBeDeleted(user);
  const email = user.email;
  await permanentlyDeleteUserAccount(user);
  await writeAuditLog({
    actorId: opts.admin.id,
    action: "delete_user",
    targetType: "user",
    targetId: user.id,
    details: `${reason} · Permanently deleted account ${email}`,
  });
  return { ok: true, deleted: true };
}

export async function addAdminNote(opts: { admin: User; targetType: string; targetId: string; body: string }) {
  const body = requireReason(opts.body, "Enter a note");
  const note = await prisma.adminNote.create({
    data: { targetType: opts.targetType, targetId: opts.targetId, authorId: opts.admin.id, body },
  });
  await writeAuditLog({
    actorId: opts.admin.id,
    action: "add_admin_note",
    targetType: opts.targetType,
    targetId: opts.targetId,
    details: body,
  });
  return note;
}

export async function syncLegacyReports() {
  const [datingReports, marketplaceReports] = await Promise.all([
    prisma.datingReport.findMany({ include: { reporter: true, reported: true } }),
    prisma.marketplaceReport.findMany({ include: { listing: true, reporter: true } }),
  ]);
  for (const report of datingReports) {
    const existing = await prisma.platformReport.findFirst({
      where: { source: "dating", sourceReportId: report.id },
    });
    if (existing) {
      if (existing.status !== report.status && ["resolved", "dismissed"].includes(report.status)) {
        await prisma.platformReport.update({
          where: { id: existing.id },
          data: { status: report.status, resolvedAt: new Date() },
        });
      }
      continue;
    }
    await prisma.platformReport.create({
      data: {
        reporterId: report.reporterId,
        reportedUserId: report.reportedId,
        targetType: "dating_profile",
        targetId: report.reportedId,
        reason: report.reason,
        details: report.details,
        severity: "high",
        status: report.status === "open" ? "open" : report.status,
        source: "dating",
        sourceReportId: report.id,
      },
    });
  }
  for (const report of marketplaceReports) {
    const existing = await prisma.platformReport.findFirst({
      where: { source: "marketplace", sourceReportId: report.id },
    });
    if (existing) continue;
    await prisma.platformReport.create({
      data: {
        reporterId: report.reporterId,
        reportedUserId: report.listing.sellerId,
        targetType: "listing",
        targetId: report.listingId,
        reason: report.reason,
        details: report.details,
        severity: report.reason.includes("scam") ? "high" : "medium",
        status: report.status === "open" ? "open" : report.status,
        source: "marketplace",
        sourceReportId: report.id,
      },
    });
  }
}

export async function listUnifiedReports(query: {
  status?: string;
  type?: string;
  severity?: string;
  q?: string;
  assigned?: string;
  page: number;
  pageSize: number;
}) {
  await syncLegacyReports();
  const where = {
    status: query.status || undefined,
    targetType: query.type || undefined,
    severity: query.severity || undefined,
    assignedToId: query.assigned === "unassigned" ? null : query.assigned || undefined,
    OR: query.q
      ? [
          { reason: { contains: query.q } },
          { details: { contains: query.q } },
          { reporter: { name: { contains: query.q } } },
          { reporter: { email: { contains: query.q } } },
          { reportedUser: { name: { contains: query.q } } },
          { reportedUser: { email: { contains: query.q } } },
        ]
      : undefined,
  };
  const skip = (query.page - 1) * query.pageSize;
  const severityRank: Record<string, number> = { critical: 4, high: 3, medium: 2, low: 1 };
  const ranked = await prisma.platformReport.findMany({
    where,
    select: { id: true, severity: true, createdAt: true },
  });
  ranked.sort((a, b) => (severityRank[b.severity] || 0) - (severityRank[a.severity] || 0) || b.createdAt.getTime() - a.createdAt.getTime());
  const pageIds = ranked.slice(skip, skip + query.pageSize).map((row) => row.id);
  const [total, unordered] = await Promise.all([
    prisma.platformReport.count({ where }),
    prisma.platformReport.findMany({
      where: { id: { in: pageIds } },
      include: { reporter: true, reportedUser: true, assignedTo: true },
    }),
  ]);
  const reports = pageIds.map((id) => unordered.find((report) => report.id === id)).filter((report): report is NonNullable<typeof report> => Boolean(report));
  return {
    reports: reports.map((report) => ({
      id: report.id,
      targetType: report.targetType,
      targetId: report.targetId,
      reason: report.reason,
      details: report.details,
      severity: report.severity,
      status: report.status,
      source: report.source,
      createdAt: report.createdAt.toISOString(),
      reporter: { id: report.reporter.id, name: report.reporter.name, email: report.reporter.email },
      reportedUser: report.reportedUser
        ? { id: report.reportedUser.id, name: report.reportedUser.name, email: report.reportedUser.email, suspended: report.reportedUser.suspended, banned: report.reportedUser.banned }
        : null,
      assignedTo: report.assignedTo ? { id: report.assignedTo.id, name: report.assignedTo.name } : null,
    })),
    page: query.page,
    pageSize: query.pageSize,
    total,
  };
}

async function loadReportContext(reportId: string) {
  const report = await prisma.platformReport.findUnique({
    where: { id: reportId },
    include: {
      reporter: true,
      reportedUser: true,
      assignedTo: true,
      notes: { include: { author: true }, orderBy: { createdAt: "asc" } },
    },
  });
  if (!report) throw new HttpError(404, "Report not found");

  let target: Record<string, unknown> | null = null;
  let messages: Array<{ id: string; body: string; createdAt: string; senderName: string }> = [];
  if (report.targetType === "job" || (report.targetType === "message" && report.targetId)) {
    const job =
      report.targetType === "job"
        ? await prisma.job.findUnique({
            where: { id: report.targetId },
            include: { poster: true, hiredHelper: true, messages: { include: { sender: true }, orderBy: { createdAt: "asc" } } },
          })
        : null;
    if (job) {
      target = { id: job.id, title: job.title, status: job.status, description: job.description, hiddenFromPublic: job.hiddenFromPublic };
      messages = job.messages.map((message) => ({
        id: message.id,
        body: message.body,
        createdAt: message.createdAt.toISOString(),
        senderName: message.sender.name,
      }));
    }
  }
  if (report.targetType === "message") {
    const jobMessage = await prisma.message.findUnique({
      where: { id: report.targetId },
      include: { sender: true, job: { include: { messages: { include: { sender: true }, orderBy: { createdAt: "asc" } } } } },
    });
    if (jobMessage) {
      target = { id: jobMessage.id, body: jobMessage.body, jobId: jobMessage.jobId, jobTitle: jobMessage.job.title };
      messages = jobMessage.job.messages.map((message) => ({
        id: message.id,
        body: message.body,
        createdAt: message.createdAt.toISOString(),
        senderName: message.sender.name,
      }));
      // Thread access is audited by the requesting admin in the report route.
    } else {
      const marketMessage = await prisma.marketplaceMessage.findUnique({
        where: { id: report.targetId },
        include: { sender: true, listing: true },
      });
      if (marketMessage) {
        const thread = await prisma.marketplaceMessage.findMany({
          where: { listingId: marketMessage.listingId },
          include: { sender: true },
          orderBy: { createdAt: "asc" },
        });
        target = { id: marketMessage.id, body: marketMessage.body, listingId: marketMessage.listingId, listingTitle: marketMessage.listing.title };
        messages = thread.map((message) => ({
          id: message.id,
          body: message.body,
          createdAt: message.createdAt.toISOString(),
          senderName: message.sender.name,
        }));
      }
    }
  }
  if (report.targetType === "service") {
    const service = await prisma.helperService.findUnique({ where: { id: report.targetId }, include: { user: true } });
    if (service) target = { id: service.id, title: service.title || service.category, description: service.description, hidden: service.hidden };
  }
  if (report.targetType === "listing") {
    const listing = await prisma.marketplaceListing.findUnique({ where: { id: report.targetId } });
    if (listing) target = { id: listing.id, title: listing.title, status: listing.status, description: listing.description };
  }
  if (report.targetType === "user" && report.reportedUser) {
    target = { id: report.reportedUser.id, name: report.reportedUser.name, email: report.reportedUser.email };
  }
  if (report.targetType === "dating_profile") {
    const profile = await prisma.datingProfile.findFirst({
      where: { OR: [{ id: report.targetId }, { userId: report.reportedUserId || report.targetId }] },
    });
    if (profile) target = { id: profile.id, bio: profile.bio, active: profile.active, city: profile.city };
  }

  const history = report.reportedUserId
    ? await prisma.platformReport.findMany({
        where: { reportedUserId: report.reportedUserId, id: { not: report.id } },
        orderBy: { createdAt: "desc" },
        take: 12,
      })
    : [];

  return {
    id: report.id,
    targetType: report.targetType,
    targetId: report.targetId,
    reason: report.reason,
    details: report.details,
    severity: report.severity,
    status: report.status,
    source: report.source,
    sourceReportId: report.sourceReportId,
    resolution: report.resolution,
    resolutionNote: report.resolutionNote,
    createdAt: report.createdAt.toISOString(),
    resolvedAt: report.resolvedAt?.toISOString() ?? null,
    reporter: { id: report.reporter.id, name: report.reporter.name, email: report.reporter.email },
    reportedUser: report.reportedUser
      ? {
          id: report.reportedUser.id,
          name: report.reportedUser.name,
          email: report.reportedUser.email,
          suspended: report.reportedUser.suspended,
          banned: report.reportedUser.banned,
          warningCount: report.reportedUser.warningCount,
        }
      : null,
    assignedTo: report.assignedTo ? { id: report.assignedTo.id, name: report.assignedTo.name } : null,
    notes: report.notes.map((note) => ({
      id: note.id,
      body: note.body,
      authorName: note.author.name,
      createdAt: note.createdAt.toISOString(),
    })),
    target,
    messages,
    history: history.map(serializePlatformReportRow),
  };
}

export async function getUnifiedReport(reportId: string) {
  await syncLegacyReports();
  return loadReportContext(reportId);
}

export async function assignReport(opts: { admin: User; reportId: string; assignedToId?: string | null }) {
  const report = await prisma.platformReport.findUnique({ where: { id: opts.reportId } });
  if (!report) throw new HttpError(404, "Report not found");
  const assignedToId = opts.assignedToId === undefined ? opts.admin.id : opts.assignedToId;
  const updated = await prisma.platformReport.update({
    where: { id: report.id },
    data: { assignedToId, status: report.status === "open" ? "in_review" : report.status },
  });
  await writeAuditLog({
    actorId: opts.admin.id,
    action: "assign_report",
    targetType: "report",
    targetId: report.id,
    details: assignedToId ? `Assigned report to ${assignedToId}` : "Unassigned report",
  });
  return loadReportContext(updated.id);
}

export async function addReportNote(opts: { admin: User; reportId: string; body: string }) {
  const report = await prisma.platformReport.findUnique({ where: { id: opts.reportId } });
  if (!report) throw new HttpError(404, "Report not found");
  const body = requireReason(opts.body, "Enter a note");
  await prisma.reportNote.create({ data: { reportId: report.id, authorId: opts.admin.id, body } });
  await writeAuditLog({
    actorId: opts.admin.id,
    action: "note_report",
    targetType: "report",
    targetId: report.id,
    details: body,
  });
  return loadReportContext(report.id);
}

async function removeReportedContent(report: { targetType: string; targetId: string; reportedUserId: string | null }, adminId: string) {
  if (report.targetType === "service") {
    await prisma.helperService.update({
      where: { id: report.targetId },
      data: { hidden: true, hiddenReason: "Removed from report review" },
    });
  } else if (report.targetType === "job") {
    await prisma.job.update({ where: { id: report.targetId }, data: { hiddenFromPublic: true } });
  } else if (report.targetType === "listing") {
    await setMarketplaceListingStatus({
      adminId,
      listingId: report.targetId,
      status: "removed",
      action: "remove_marketplace_listing",
      details: "Removed listing from report review",
    });
  } else if (report.targetType === "message") {
    const jobMessage = await prisma.message.findUnique({ where: { id: report.targetId } });
    if (jobMessage) await prisma.message.update({ where: { id: jobMessage.id }, data: { body: "[removed by owner]" } });
    const marketMessage = await prisma.marketplaceMessage.findUnique({ where: { id: report.targetId } });
    if (marketMessage) await prisma.marketplaceMessage.update({ where: { id: marketMessage.id }, data: { body: "[removed by owner]" } });
  } else if (report.targetType === "review") {
    await prisma.review.deleteMany({ where: { id: report.targetId } });
  } else if (report.targetType === "dating_profile") {
    const profile = await prisma.datingProfile.findFirst({
      where: { OR: [{ id: report.targetId }, { userId: report.reportedUserId || "" }] },
    });
    if (profile) await hideDatingProfile(adminId, profile.id, true);
  }
}

export async function actOnReport(opts: {
  admin: User;
  reportId: string;
  action: "resolve" | "dismiss" | "escalate" | "warn" | "remove_content" | "suspend" | "ban";
  reason?: string;
  durationHours?: number | null;
}) {
  const report = await prisma.platformReport.findUnique({ where: { id: opts.reportId } });
  if (!report) throw new HttpError(404, "Report not found");
  const reason = opts.reason?.trim() || `${opts.action} from report ${report.id}`;

  if (opts.action === "escalate") {
    await prisma.platformReport.update({
      where: { id: report.id },
      data: { status: "escalated", resolutionNote: reason },
    });
  } else if (opts.action === "warn") {
    if (!report.reportedUserId) throw new HttpError(400, "This report has no member to warn");
    await warnUser({ admin: opts.admin, userId: report.reportedUserId, reason, reportId: report.id });
    await prisma.platformReport.update({
      where: { id: report.id },
      data: { status: "resolved", resolution: "warn", resolutionNote: reason, resolvedAt: new Date() },
    });
  } else if (opts.action === "remove_content") {
    if (report.targetType === "user") throw new HttpError(400, "Account reports cannot remove content. Warn, suspend, or ban the member instead.");
    await removeReportedContent(report, opts.admin.id);
    await prisma.platformReport.update({
      where: { id: report.id },
      data: { status: "resolved", resolution: "remove_content", resolutionNote: reason, resolvedAt: new Date() },
    });
  } else if (opts.action === "suspend") {
    if (!report.reportedUserId) throw new HttpError(400, "This report has no member to suspend");
    await suspendUser({ admin: opts.admin, userId: report.reportedUserId, reason, durationHours: opts.durationHours });
    await prisma.platformReport.update({
      where: { id: report.id },
      data: { status: "resolved", resolution: "suspend", resolutionNote: reason, resolvedAt: new Date() },
    });
  } else if (opts.action === "ban") {
    if (!report.reportedUserId) throw new HttpError(400, "This report has no member to ban");
    await banUser({ admin: opts.admin, userId: report.reportedUserId, reason });
    await prisma.platformReport.update({
      where: { id: report.id },
      data: { status: "resolved", resolution: "ban", resolutionNote: reason, resolvedAt: new Date() },
    });
  } else {
    const status = opts.action === "dismiss" ? "dismissed" : "resolved";
    await prisma.platformReport.update({
      where: { id: report.id },
      data: { status, resolution: opts.action, resolutionNote: reason, resolvedAt: new Date() },
    });
  }

  if (report.source === "dating" && report.sourceReportId && ["resolve", "dismiss", "warn", "remove_content", "suspend", "ban"].includes(opts.action)) {
    const datingAction =
      opts.action === "dismiss" ? "dismiss" : opts.action === "remove_content" ? "hide_profile" : opts.action === "suspend" || opts.action === "ban" ? "suspend_user" : "resolve";
    await resolveDatingReport({ adminId: opts.admin.id, reportId: report.sourceReportId, action: datingAction }).catch(() => undefined);
  }
  if (report.source === "marketplace" && report.sourceReportId && ["resolve", "dismiss", "warn", "remove_content", "suspend", "ban"].includes(opts.action)) {
    const marketAction =
      opts.action === "dismiss" ? "dismiss" : opts.action === "remove_content" ? "remove_listing" : opts.action === "suspend" || opts.action === "ban" ? "suspend_seller" : "resolve";
    await resolveMarketplaceReport({ adminId: opts.admin.id, reportId: report.sourceReportId, action: marketAction }).catch(() => undefined);
  }

  await writeAuditLog({
    actorId: opts.admin.id,
    action: `report_${opts.action}`,
    targetType: "report",
    targetId: report.id,
    details: reason,
  });
  return loadReportContext(report.id);
}

export async function listAdminServices(query: { q?: string; hidden?: string; custom?: string; offering?: string; page: number; pageSize: number }) {
  const offeringFilter =
    query.offering === "all"
      ? undefined
      : query.offering === "false"
        ? { offerServices: false }
        : { offerServices: true, suspended: false, banned: false };
  const where = {
    hidden: query.hidden === "true" ? true : query.hidden === "false" ? false : undefined,
    isCustom: query.custom === "true" ? true : query.custom === "false" ? false : undefined,
    user: offeringFilter,
    OR: query.q
      ? [
          { title: { contains: query.q } },
          { description: { contains: query.q } },
          { category: { contains: query.q } },
          { user: { name: { contains: query.q } } },
          { user: { email: { contains: query.q } } },
        ]
      : undefined,
  };
  const skip = (query.page - 1) * query.pageSize;
  const [total, services] = await Promise.all([
    prisma.helperService.count({ where }),
    prisma.helperService.findMany({
      where,
      include: { user: true },
      orderBy: { updatedAt: "desc" },
      skip,
      take: query.pageSize,
    }),
  ]);
  return {
    services: services.map((service) => ({
      id: service.id,
      title: service.title || service.category,
      description: service.description || service.experience,
      category: service.category,
      categoryGroup: service.categoryGroup,
      isCustom: service.isCustom,
      hidden: service.hidden,
      hiddenReason: service.hiddenReason,
      rateType: service.rateType,
      rateAmount: service.rateAmount,
      currency: service.currency,
      helper: {
        id: service.user.id,
        name: service.user.name,
        email: service.user.email,
        suspended: service.user.suspended,
        banned: service.user.banned,
        offerServices: service.user.offerServices,
      },
      offered: Boolean(service.user.offerServices && !service.user.suspended && !service.user.banned && !service.hidden),
      updatedAt: service.updatedAt.toISOString(),
    })),
    total,
    page: query.page,
    pageSize: query.pageSize,
  };
}

export async function updateAdminService(opts: {
  admin: User;
  serviceId: string;
  patch: { title?: string; description?: string; rateAmount?: number; hidden?: boolean; hiddenReason?: string };
}) {
  const service = await prisma.helperService.findUnique({ where: { id: opts.serviceId } });
  if (!service) throw new HttpError(404, "Service not found");
  const updated = await prisma.helperService.update({
    where: { id: service.id },
    data: {
      title: opts.patch.title?.trim(),
      description: opts.patch.description?.trim(),
      rateAmount: opts.patch.rateAmount,
      hidden: opts.patch.hidden,
      hiddenReason: opts.patch.hiddenReason?.trim(),
    },
  });
  await writeAuditLog({
    actorId: opts.admin.id,
    action: opts.patch.hidden === true ? "hide_service" : opts.patch.hidden === false ? "unhide_service" : "edit_service",
    targetType: "service",
    targetId: service.id,
    details: opts.patch.hiddenReason || `Updated service ${updated.title || updated.category}`,
  });
  return updated;
}

export async function deleteAdminService(opts: { admin: User; serviceId: string; reason: string; confirm: string }) {
  if (opts.confirm !== "DELETE") throw new HttpError(400, "Type DELETE to confirm");
  const reason = requireReason(opts.reason);
  const service = await prisma.helperService.findUnique({ where: { id: opts.serviceId } });
  if (!service) throw new HttpError(404, "Service not found");
  await prisma.helperService.delete({ where: { id: service.id } });
  await writeAuditLog({
    actorId: opts.admin.id,
    action: "delete_service",
    targetType: "service",
    targetId: service.id,
    details: `${reason} · Removed ${service.title || service.category}`,
  });
  return { ok: true };
}

export async function updateAdminBooking(opts: {
  admin: User;
  jobId: string;
  patch: { title?: string; description?: string; hiddenFromPublic?: boolean; status?: string };
}) {
  const job = await prisma.job.findUnique({ where: { id: opts.jobId } });
  if (!job) throw new HttpError(404, "Booking not found");
  const updated = await prisma.job.update({
    where: { id: job.id },
    data: {
      title: opts.patch.title?.trim(),
      description: opts.patch.description?.trim(),
      hiddenFromPublic: opts.patch.hiddenFromPublic,
      status: opts.patch.status,
    },
  });
  if (opts.patch.status === "completed") {
    const payment = await prisma.jobPayment.findUnique({ where: { jobId: job.id } });
    if (payment && payment.status !== "released" && payment.status !== "refunded") {
      const { releaseJobPayment } = await import("./payments.js");
      await releaseJobPayment(job.id, { allowDisputed: true });
    }
  }
  await writeAuditLog({
    actorId: opts.admin.id,
    action: opts.patch.hiddenFromPublic === true ? "hide_job" : opts.patch.status === "completed" ? "complete_booking" : "edit_booking",
    targetType: "booking",
    targetId: job.id,
    details: `Updated ${updated.title}`,
  });
  return updated;
}

export async function listMarketplaceOrders(query: { q?: string; status?: string; page: number; pageSize: number }) {
  const where = {
    status: query.status || undefined,
    OR: query.q
      ? [
          { listing: { title: { contains: query.q } } },
          { buyer: { name: { contains: query.q } } },
          { seller: { name: { contains: query.q } } },
        ]
      : undefined,
  };
  const skip = (query.page - 1) * query.pageSize;
  const [total, orders] = await Promise.all([
    prisma.marketplaceOrder.count({ where }),
    prisma.marketplaceOrder.findMany({
      where,
      include: { listing: true, buyer: true, seller: true, payment: true, dispute: true },
      orderBy: { createdAt: "desc" },
      skip,
      take: query.pageSize,
    }),
  ]);
  return {
    orders: orders.map((order) => ({
      id: order.id,
      listingId: order.listingId,
      listingTitle: order.listing.title,
      status: order.status,
      amountCents: order.amountCents,
      currency: order.currency,
      buyer: { id: order.buyer.id, name: order.buyer.name, email: order.buyer.email },
      seller: { id: order.seller.id, name: order.seller.name, email: order.seller.email },
      paymentStatus: order.payment?.status || "",
      disputeStatus: order.dispute?.status || "",
      createdAt: order.createdAt.toISOString(),
    })),
    total,
    page: query.page,
    pageSize: query.pageSize,
  };
}

export async function getMarketplaceOrderDetail(orderId: string) {
  const order = await prisma.marketplaceOrder.findUnique({
    where: { id: orderId },
    include: { listing: true, buyer: true, seller: true, payment: true, dispute: true },
  });
  if (!order) throw new HttpError(404, "Order not found");
  const messages = await prisma.marketplaceMessage.findMany({
    where: { listingId: order.listingId },
    include: { sender: true },
    orderBy: { createdAt: "asc" },
  });
  return {
    id: order.id,
    listingTitle: order.listing.title,
    status: order.status,
    amountCents: order.amountCents,
    currency: order.currency,
    fulfillment: order.fulfillment,
    buyer: { id: order.buyer.id, name: order.buyer.name, email: order.buyer.email },
    seller: { id: order.seller.id, name: order.seller.name, email: order.seller.email },
    payment: order.payment
      ? { status: order.payment.status, amountCents: order.payment.amountCents, refundedAmountCents: order.payment.refundedAmountCents }
      : null,
    dispute: order.dispute,
    messages: messages.map((message) => ({
      id: message.id,
      body: message.body,
      senderName: message.sender.name,
      createdAt: message.createdAt.toISOString(),
    })),
  };
}

export async function adminCancelMarketplaceOrder(opts: { admin: User; orderId: string; reason: string }) {
  const reason = requireReason(opts.reason);
  const order = await prisma.marketplaceOrder.findUnique({ where: { id: opts.orderId }, include: { payment: true } });
  if (!order) throw new HttpError(404, "Order not found");
  if (order.payment && !["released", "refunded"].includes(order.payment.status)) {
    await refundMarketplacePayment(order.id);
  }
  await prisma.marketplaceOrder.update({
    where: { id: order.id },
    data: { status: "cancelled", cancelledBy: "admin" },
  });
  await writeAuditLog({
    actorId: opts.admin.id,
    action: "cancel_marketplace_order",
    targetType: "marketplace_order",
    targetId: order.id,
    details: reason,
  });
  return getMarketplaceOrderDetail(order.id);
}

export async function adminRefundMarketplaceOrder(opts: { admin: User; orderId: string; reason: string; amountCents?: number }) {
  const reason = requireReason(opts.reason);
  const order = await prisma.marketplaceOrder.findUnique({ where: { id: opts.orderId } });
  if (!order) throw new HttpError(404, "Order not found");
  await refundMarketplacePayment(order.id, opts.amountCents);
  await writeAuditLog({
    actorId: opts.admin.id,
    action: "refund_marketplace_order",
    targetType: "marketplace_order",
    targetId: order.id,
    details: reason,
  });
  return getMarketplaceOrderDetail(order.id);
}

export async function listAdminPayments(query: { q?: string; status?: string; page: number; pageSize: number }) {
  const skip = (query.page - 1) * query.pageSize;
  const jobWhere = {
    status: query.status || undefined,
    OR: query.q
      ? [{ receiptNumber: { contains: query.q } }, { job: { title: { contains: query.q } } }, { hirer: { name: { contains: query.q } } }]
      : undefined,
  };
  const [jobPayments, marketplacePayments, memberships, disputes] = await Promise.all([
    prisma.jobPayment.findMany({
      where: jobWhere,
      include: { job: true, hirer: true, worker: true },
      orderBy: { createdAt: "desc" },
      take: 80,
    }),
    prisma.marketplacePayment.findMany({
      include: { order: { include: { listing: true } }, buyer: true, seller: true },
      orderBy: { createdAt: "desc" },
      take: 80,
    }),
    prisma.membershipPayment.findMany({ include: { user: true }, orderBy: { createdAt: "desc" }, take: 80 }),
    prisma.dispute.findMany({ where: { status: "open" }, include: { job: true }, take: 40 }),
  ]);
  const rows = [
    ...jobPayments.map((payment) => ({
      id: payment.id,
      kind: "job",
      title: payment.job.title,
      amount: payment.amount,
      currency: payment.currency,
      status: payment.status,
      party: `${payment.hirer.name} → ${payment.worker.name}`,
      stripeId: payment.stripePaymentIntentId,
      createdAt: payment.createdAt.toISOString(),
    })),
    ...marketplacePayments.map((payment) => ({
      id: payment.id,
      kind: "marketplace",
      title: payment.order.listing.title,
      amount: payment.amountCents / 100,
      currency: payment.currency,
      status: payment.status,
      party: `${payment.buyer.name} → ${payment.seller.name}`,
      stripeId: payment.stripePaymentIntentId,
      createdAt: payment.createdAt.toISOString(),
    })),
    ...memberships.map((payment) => ({
      id: payment.id,
      kind: "membership",
      title: `${payment.user.name} membership`,
      amount: payment.amount,
      currency: payment.currency,
      status: payment.status,
      party: payment.user.email,
      stripeId: payment.stripeSessionId,
      createdAt: payment.createdAt.toISOString(),
    })),
  ]
    .filter((row) => !query.status || row.status === query.status)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return {
    payments: rows.slice(skip, skip + query.pageSize),
    total: rows.length,
    page: query.page,
    pageSize: query.pageSize,
    openDisputes: disputes.length,
    stripeEnabled: Boolean(process.env.STRIPE_SECRET_KEY),
  };
}

export async function refundAdminPayment(opts: { admin: User; kind: string; paymentId: string; reason: string }) {
  const reason = requireReason(opts.reason);
  if (opts.kind === "job") {
    const payment = await prisma.jobPayment.findUnique({ where: { id: opts.paymentId } });
    if (!payment) throw new HttpError(404, "Payment not found");
    await refundJobPayment(payment.jobId);
  } else if (opts.kind === "marketplace") {
    const payment = await prisma.marketplacePayment.findUnique({ where: { id: opts.paymentId } });
    if (!payment) throw new HttpError(404, "Payment not found");
    await refundMarketplacePayment(payment.orderId);
  } else {
    throw new HttpError(400, "Membership refunds are handled in Stripe Dashboard");
  }
  await writeAuditLog({
    actorId: opts.admin.id,
    action: "refund_payment",
    targetType: "payment",
    targetId: opts.paymentId,
    details: reason,
  });
  return { ok: true };
}

export async function listReportedMessages() {
  await syncLegacyReports();
  const reports = await prisma.platformReport.findMany({
    where: { targetType: "message" },
    include: { reporter: true, reportedUser: true },
    orderBy: { createdAt: "desc" },
    take: 80,
  });
  return {
    threads: reports.map((report) => ({
      reportId: report.id,
      status: report.status,
      reason: report.reason,
      targetId: report.targetId,
      reporterName: report.reporter.name,
      reportedName: report.reportedUser?.name || "",
      createdAt: report.createdAt.toISOString(),
    })),
  };
}

export async function globalAdminSearch(q: string) {
  const query = q.trim();
  if (query.length < 2) return { users: [], jobs: [], services: [], listings: [], reports: [] };
  const [users, jobs, services, listings, reports] = await Promise.all([
    prisma.user.findMany({
      where: { OR: [{ name: { contains: query } }, { email: { contains: query } }, { city: { contains: query } }] },
      take: 8,
    }),
    prisma.job.findMany({
      where: { OR: [{ title: { contains: query } }, { description: { contains: query } }] },
      take: 8,
    }),
    prisma.helperService.findMany({
      where: { OR: [{ title: { contains: query } }, { category: { contains: query } }, { description: { contains: query } }] },
      include: { user: true },
      take: 8,
    }),
    prisma.marketplaceListing.findMany({
      where: { OR: [{ title: { contains: query } }, { description: { contains: query } }] },
      take: 8,
    }),
    prisma.platformReport.findMany({
      where: { OR: [{ reason: { contains: query } }, { details: { contains: query } }] },
      take: 8,
    }),
  ]);
  return {
    users: users.map((user) => ({ id: user.id, name: user.name, email: user.email })),
    jobs: jobs.map((job) => ({ id: job.id, title: job.title, status: job.status })),
    services: services.map((service) => ({ id: service.id, title: service.title || service.category, helperName: service.user.name })),
    listings: listings.map((listing) => ({ id: listing.id, title: listing.title, status: listing.status })),
    reports: reports.map((report) => ({ id: report.id, reason: report.reason, status: report.status })),
  };
}

function rangeStart(range: string) {
  const now = Date.now();
  if (range === "7d") return new Date(now - 7 * 24 * 60 * 60 * 1000);
  if (range === "30d") return new Date(now - 30 * 24 * 60 * 60 * 1000);
  if (range === "90d") return new Date(now - 90 * 24 * 60 * 60 * 1000);
  return null;
}

export async function controlOverview(range = "30d") {
  await syncLegacyReports();
  const since = rangeStart(range);
  const created = since ? { createdAt: { gte: since } } : {};
  const [
    totalUsers,
    newSignups,
    activeMembers,
    membershipRevenue,
    openReports,
    openDisputes,
    openMarketplaceDisputes,
    jobs,
    bookings,
    listings,
    services,
    pendingPayouts,
    heldPayments,
  ] = await Promise.all([
    prisma.user.count(),
    prisma.user.count({ where: created }),
    prisma.user.count({ where: { membershipStatus: "active" } }),
    prisma.membershipPayment.aggregate({ where: { status: "approved", ...created }, _sum: { amount: true } }),
    prisma.platformReport.count({ where: { status: { in: ["open", "in_review", "escalated"] } } }),
    prisma.dispute.count({ where: { status: "open" } }),
    prisma.marketplaceDispute.count({ where: { status: "open" } }),
    prisma.job.count({ where: created }),
    prisma.job.count({ where: { hiredHelperId: { not: null }, ...created } }),
    prisma.marketplaceListing.count({ where: created }),
    prisma.helperService.count({
      where: { hidden: false, user: { offerServices: true, suspended: false, banned: false } },
    }),
    prisma.jobPayment.count({ where: { status: { in: ["held", "held_in_escrow", "authorized"] } } }),
    prisma.jobPayment.aggregate({
      where: { status: { in: ["held", "held_in_escrow", "authorized", "disputed"] } },
      _sum: { amount: true },
    }),
  ]);
  return {
    range,
    totals: {
      totalUsers,
      newSignups,
      activeMembers,
      membershipRevenue: membershipRevenue._sum.amount || 0,
      openReports,
      openDisputes: openDisputes + openMarketplaceDisputes,
      jobs,
      bookings,
      listings,
      services,
      pendingPayouts,
      escrowHeld: heldPayments._sum.amount || 0,
    },
  };
}

export async function listAuditLogs(query: { q?: string; action?: string; targetType?: string; page: number; pageSize: number }) {
  const where = {
    action: query.action || undefined,
    targetType: query.targetType || undefined,
    OR: query.q
      ? [{ action: { contains: query.q } }, { details: { contains: query.q } }, { targetId: { contains: query.q } }, { actor: { name: { contains: query.q } } }]
      : undefined,
  };
  const skip = (query.page - 1) * query.pageSize;
  const [total, logs] = await Promise.all([
    prisma.adminAuditLog.count({ where }),
    prisma.adminAuditLog.findMany({
      where,
      include: { actor: true },
      orderBy: { createdAt: "desc" },
      skip,
      take: query.pageSize,
    }),
  ]);
  return {
    logs: logs.map((log) => ({
      id: log.id,
      action: log.action,
      targetType: log.targetType,
      targetId: log.targetId,
      details: log.details,
      createdAt: log.createdAt.toISOString(),
      actor: { id: log.actor.id, name: log.actor.name, email: log.actor.email },
    })),
    total,
    page: query.page,
    pageSize: query.pageSize,
  };
}

export async function bulkMemberAction(opts: {
  admin: User;
  userIds: string[];
  action: "suspend" | "unsuspend" | "ban" | "warn" | "force_logout" | "grant_membership" | "revoke_membership";
  reason: string;
  durationHours?: number | null;
}) {
  const reason = requireReason(opts.reason);
  const results = [];
  for (const userId of opts.userIds.slice(0, 50)) {
    const target = await prisma.user.findUnique({ where: { id: userId } });
    if (target && /^tester(0[1-9]|1[0-5])@playbunny\.app$/i.test(target.email)) continue;
    if (opts.action === "suspend") results.push(await suspendUser({ admin: opts.admin, userId, reason, durationHours: opts.durationHours }));
    if (opts.action === "unsuspend") results.push(await unsuspendUser({ admin: opts.admin, userId, reason }));
    if (opts.action === "ban") results.push(await banUser({ admin: opts.admin, userId, reason }));
    if (opts.action === "warn") results.push(await warnUser({ admin: opts.admin, userId, reason }));
    if (opts.action === "force_logout") results.push(await forceLogoutUser({ admin: opts.admin, userId, reason }));
    if (opts.action === "grant_membership") results.push(await grantMembership(opts.admin, userId));
    if (opts.action === "revoke_membership") {
      await prisma.user.update({
        where: { id: userId },
        data: { membershipStatus: "canceled", membershipExpiresAt: new Date() },
      });
      await writeAuditLog({
        actorId: opts.admin.id,
        action: "revoke_membership",
        targetType: "user",
        targetId: userId,
        details: reason,
      });
      results.push(await serializeControlUser(userId));
    }
  }
  return { updated: results.length };
}

export async function grantMembership(admin: User, userId: string) {
  const user = await loadTargetUser(userId);
  const from = user.membershipExpiresAt && user.membershipExpiresAt.getTime() > Date.now() ? user.membershipExpiresAt : new Date();
  const expires = new Date(from);
  expires.setDate(expires.getDate() + MEMBERSHIP_DAYS);
  await prisma.user.update({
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
  return serializeControlUser(user.id);
}

export { REPORT_STATUSES };

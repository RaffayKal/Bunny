import { prisma } from "../db.js";
import { HttpError } from "./http.js";

export const REPORT_TARGET_TYPES = ["user", "job", "service", "listing", "message", "review", "dating_profile"] as const;
export const REPORT_REASONS = [
  "spam",
  "scam",
  "harassment",
  "hate",
  "sexual_content",
  "violence",
  "impersonation",
  "prohibited",
  "safety",
  "other",
] as const;
export const REPORT_SEVERITIES = ["low", "medium", "high", "critical"] as const;
export const REPORT_STATUSES = ["open", "in_review", "escalated", "resolved", "dismissed"] as const;

export type ReportTargetType = (typeof REPORT_TARGET_TYPES)[number];

function severityForReason(reason: string) {
  if (["violence", "sexual_content", "safety"].includes(reason)) return "critical";
  if (["scam", "hate", "harassment"].includes(reason)) return "high";
  if (["impersonation", "prohibited"].includes(reason)) return "medium";
  return "low";
}

async function resolveTarget(targetType: ReportTargetType, targetId: string) {
  if (targetType === "user") {
    const user = await prisma.user.findUnique({ where: { id: targetId } });
    if (!user) throw new HttpError(404, "That member was not found");
    return { reportedUserId: user.id, title: user.name };
  }
  if (targetType === "job") {
    const job = await prisma.job.findUnique({ where: { id: targetId } });
    if (!job) throw new HttpError(404, "That job was not found");
    return { reportedUserId: job.posterId, title: job.title };
  }
  if (targetType === "service") {
    const service = await prisma.helperService.findUnique({ where: { id: targetId } });
    if (!service) throw new HttpError(404, "That service was not found");
    return { reportedUserId: service.userId, title: service.title || service.category };
  }
  if (targetType === "listing") {
    const listing = await prisma.marketplaceListing.findUnique({ where: { id: targetId } });
    if (!listing) throw new HttpError(404, "That listing was not found");
    return { reportedUserId: listing.sellerId, title: listing.title };
  }
  if (targetType === "message") {
    const jobMessage = await prisma.message.findUnique({ where: { id: targetId } });
    if (jobMessage) return { reportedUserId: jobMessage.senderId, title: "Job message" };
    const marketMessage = await prisma.marketplaceMessage.findUnique({ where: { id: targetId } });
    if (marketMessage) return { reportedUserId: marketMessage.senderId, title: "Marketplace message" };
    throw new HttpError(404, "That message was not found");
  }
  if (targetType === "review") {
    const review = await prisma.review.findUnique({ where: { id: targetId } });
    if (!review) throw new HttpError(404, "That review was not found");
    return { reportedUserId: review.reviewerId, title: "Review" };
  }
  const profile = await prisma.datingProfile.findUnique({ where: { id: targetId } });
  if (!profile) throw new HttpError(404, "That Dating profile was not found");
  return { reportedUserId: profile.userId, title: "Dating profile" };
}

export async function createPlatformReport(opts: {
  reporterId: string;
  targetType: ReportTargetType;
  targetId: string;
  reason: string;
  details?: string;
}) {
  if (!(REPORT_REASONS as readonly string[]).includes(opts.reason)) {
    throw new HttpError(400, "Choose a report reason");
  }
  const target = await resolveTarget(opts.targetType, opts.targetId);
  if (target.reportedUserId === opts.reporterId) {
    throw new HttpError(400, "You cannot report yourself or your own content");
  }
  const existing = await prisma.platformReport.findFirst({
    where: {
      reporterId: opts.reporterId,
      targetType: opts.targetType,
      targetId: opts.targetId,
      status: { in: ["open", "in_review", "escalated"] },
    },
  });
  if (existing) {
    throw new HttpError(409, "You already have an open report on this item");
  }
  return prisma.platformReport.create({
    data: {
      reporterId: opts.reporterId,
      reportedUserId: target.reportedUserId,
      targetType: opts.targetType,
      targetId: opts.targetId,
      reason: opts.reason,
      details: opts.details?.trim() || "",
      severity: severityForReason(opts.reason),
      status: "open",
      source: "platform",
    },
  });
}

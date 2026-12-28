import type { User } from "@prisma/client";
import type { PublicUser, SessionUser, MembershipStatus } from "@bunny/shared";
import { prisma } from "../db.js";
import { parseJsonArray } from "./ids.js";
import { serializeService } from "./helpers.js";

export function isMembershipActive(user: Pick<User, "membershipStatus" | "membershipExpiresAt">) {
  if (user.membershipStatus !== "active") return false;
  if (user.membershipExpiresAt && user.membershipExpiresAt.getTime() < Date.now()) return false;
  return true;
}

export async function refreshMembership(user: User) {
  if (
    user.membershipStatus === "active" &&
    user.membershipExpiresAt &&
    user.membershipExpiresAt.getTime() < Date.now()
  ) {
    return prisma.user.update({
      where: { id: user.id },
      data: { membershipStatus: "expired" },
    });
  }
  return user;
}

export async function ratingStats(userId: string) {
  const agg = await prisma.review.aggregate({
    where: { revieweeId: userId, hidden: false },
    _avg: { rating: true },
    _count: { rating: true },
  });
  return {
    averageRating: agg._count.rating ? Number(agg._avg.rating?.toFixed(2)) : null,
    reviewCount: agg._count.rating,
  };
}

export async function reliabilityStats(user: User) {
  const completedJobsCount = await prisma.job.count({
    where: { hiredHelperId: user.id, status: "completed" },
  });
  const incidents = user.noShowCount + user.helperCancelCount;
  const denom = completedJobsCount + incidents;
  const reliabilityPercent = denom === 0 ? 100 : Math.round((completedJobsCount / denom) * 100);
  const accepted = await prisma.job.findMany({
    where: { hiredHelperId: user.id, acceptedAt: { not: null } },
    select: { createdAt: true, acceptedAt: true },
    take: 40,
    orderBy: { acceptedAt: "desc" },
  });
  const samples = accepted
    .map((job) => (job.acceptedAt ? (job.acceptedAt.getTime() - job.createdAt.getTime()) / 60000 : null))
    .filter((value): value is number => value !== null && value >= 0);
  const avgResponseMinutes = samples.length
    ? Math.max(1, Math.round(samples.reduce((sum, value) => sum + value, 0) / samples.length))
    : user.offerServices
      ? 12
      : null;
  const stats = await ratingStats(user.id);
  const topBunny =
    user.verifiedBadge ||
    (user.offerServices &&
      reliabilityPercent >= 95 &&
      (stats.averageRating ?? 5) >= 4.7 &&
      completedJobsCount >= 1);
  return {
    reliabilityPercent,
    completedJobsCount,
    avgResponseMinutes,
    topBunny,
    averageRating: stats.averageRating,
    reviewCount: stats.reviewCount,
  };
}

export async function toPublicUser(user: User): Promise<PublicUser> {
  const stats = await reliabilityStats(user);
  return {
    id: user.id,
    name: user.name,
    country: user.country,
    city: user.city,
    postalCode: user.postalCode,
    bio: user.bio,
    skills: parseJsonArray(user.skills),
    membershipActive: isMembershipActive(user),
    averageRating: stats.averageRating,
    reviewCount: stats.reviewCount,
    createdAt: user.createdAt.toISOString(),
    offerServices: user.offerServices,
    availability: user.availability,
    serviceExperience: user.serviceExperience,
    currency: user.currency,
    availableToday: user.availableToday,
    bringsOwnTools: user.bringsOwnTools,
    hasTruckVan: user.hasTruckVan,
    reliabilityPercent: stats.reliabilityPercent,
    completedJobsCount: stats.completedJobsCount,
    avgResponseMinutes: stats.avgResponseMinutes,
    topBunny: stats.topBunny,
    noShowCount: user.noShowCount,
    helperCancelCount: user.helperCancelCount,
    verifiedBadge: user.verifiedBadge,
    backgroundCheckedBadge: user.backgroundCheckedBadge,
  };
}

export async function toSessionUser(user: User): Promise<SessionUser> {
  const publicUser = await toPublicUser(user);
  const methodCount = await prisma.savedPaymentMethod.count({ where: { userId: user.id } });
  const services = await prisma.helperService.findMany({
    where: { userId: user.id },
    orderBy: [{ isCustom: "asc" }, { category: "asc" }, { title: "asc" }],
  });
  return {
    ...publicUser,
    email: user.email,
    isAdmin: user.isAdmin,
    membershipStatus: user.membershipStatus as MembershipStatus,
    membershipExpiresAt: user.membershipExpiresAt?.toISOString() ?? null,
    membershipSource: user.membershipSource,
    hasPaymentMethod: methodCount > 0,
    payoutAccountStatus: user.payoutAccountStatus,
    payoutCashtag: user.payoutCashtag,
    payoutBankNickname: user.payoutBankNickname,
    payoutBankName: user.payoutBankName,
    payoutAccountType: user.payoutAccountType,
    payoutLast4: user.payoutLast4,
    payoutCountry: user.payoutCountry,
    payoutRail: user.payoutRail,
    emailVerified: user.emailVerified,
    verifiedBadge: user.verifiedBadge,
    backgroundCheckedBadge: user.backgroundCheckedBadge,
    backgroundCheckStatus: user.backgroundCheckStatus,
    notifyEmail: user.notifyEmail,
    notifyInApp: user.notifyInApp,
    services: services.map(serializeService),
  };
}

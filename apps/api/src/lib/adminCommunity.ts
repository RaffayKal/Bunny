import type {
  AdminDatingProfileDto,
  AdminDatingReportDto,
  AdminMarketplaceListingDto,
  AdminMarketplaceReportDto,
} from "@bunny/shared";
import { prisma } from "../db.js";
import { writeAuditLog } from "./audit.js";
import { deleteDatingPhoto } from "./dating.js";
import { HttpError } from "./http.js";
import { deleteStoredPhoto } from "./storage.js";
import { serializeMarketplacePhoto } from "./buySell.js";

export async function countMutualDatingMatches() {
  const likes = await prisma.datingAction.findMany({
    where: { action: "interested" },
    select: { fromUserId: true, toUserId: true },
  });
  const pairs = new Set(likes.map((item) => `${item.fromUserId}:${item.toUserId}`));
  let matches = 0;
  for (const like of likes) {
    if (like.fromUserId < like.toUserId && pairs.has(`${like.toUserId}:${like.fromUserId}`)) {
      matches += 1;
    }
  }
  return matches;
}

export async function communityOverviewCounts() {
  const [
    totalProfiles,
    activeProfiles,
    openDatingReports,
    mutualMatches,
    activeListings,
    pendingListings,
    soldListings,
    totalOffers,
    openMarketplaceReports,
  ] = await Promise.all([
    prisma.datingProfile.count(),
    prisma.datingProfile.count({ where: { active: true, user: { suspended: false } } }),
    prisma.datingReport.count({ where: { status: "open" } }),
    countMutualDatingMatches(),
    prisma.marketplaceListing.count({ where: { status: "active" } }),
    prisma.marketplaceListing.count({ where: { status: "pending" } }),
    prisma.marketplaceListing.count({ where: { status: "sold" } }),
    prisma.marketplaceOffer.count(),
    prisma.marketplaceReport.count({ where: { status: "open" } }),
  ]);
  return {
    dating: {
      totalProfiles,
      activeProfiles,
      openReports: openDatingReports,
      mutualMatches,
    },
    marketplace: {
      activeListings,
      pendingListings,
      soldListings,
      pendingOrSoldListings: pendingListings + soldListings,
      totalOffers,
      openReports: openMarketplaceReports,
    },
  };
}

function datingPhotoDtos(photos: Array<{ id: string; mimeType: string; isPrimary: boolean; sortOrder: number }>) {
  return [...photos]
    .sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary) || a.sortOrder - b.sortOrder)
    .map((photo) => ({
      id: photo.id,
      url: `/api/dating/photos/${photo.id}`,
      mimeType: photo.mimeType,
      isPrimary: photo.isPrimary,
      sortOrder: photo.sortOrder,
    }));
}

export async function serializeAdminDatingProfile(profileId: string): Promise<AdminDatingProfileDto> {
  const profile = await prisma.datingProfile.findUnique({
    where: { id: profileId },
    include: { user: true, photos: true },
  });
  if (!profile) throw new HttpError(404, "Dating profile not found");
  const [reportCount, openReportCount] = await Promise.all([
    prisma.datingReport.count({ where: { reportedId: profile.userId } }),
    prisma.datingReport.count({ where: { reportedId: profile.userId, status: "open" } }),
  ]);
  return {
    id: profile.id,
    userId: profile.userId,
    name: profile.user.name,
    email: profile.user.email,
    age: profile.age >= 18 ? profile.age : null,
    bio: profile.bio,
    country: profile.country,
    city: profile.city,
    county: profile.county,
    active: profile.active,
    hidden: !profile.active,
    photoCount: profile.photos.length,
    reportCount,
    openReportCount,
    suspended: profile.user.suspended,
    lastActiveAt: profile.lastActiveAt.toISOString(),
    createdAt: profile.createdAt.toISOString(),
    photos: datingPhotoDtos(profile.photos),
  };
}

export async function serializeAdminDatingReport(reportId: string): Promise<AdminDatingReportDto> {
  const report = await prisma.datingReport.findUnique({
    where: { id: reportId },
    include: {
      reporter: true,
      reported: { include: { datingProfile: true } },
    },
  });
  if (!report) throw new HttpError(404, "Dating report not found");
  return {
    id: report.id,
    reason: report.reason,
    details: report.details,
    status: report.status,
    createdAt: report.createdAt.toISOString(),
    reporter: { id: report.reporter.id, name: report.reporter.name, email: report.reporter.email },
    reported: {
      id: report.reported.id,
      name: report.reported.name,
      email: report.reported.email,
      suspended: report.reported.suspended,
    },
    profile: report.reported.datingProfile
      ? {
          id: report.reported.datingProfile.id,
          active: report.reported.datingProfile.active,
          city: report.reported.datingProfile.city,
          county: report.reported.datingProfile.county,
        }
      : null,
  };
}

export async function serializeAdminMarketplaceListing(listingId: string): Promise<AdminMarketplaceListingDto> {
  const listing = await prisma.marketplaceListing.findUnique({
    where: { id: listingId },
    include: {
      seller: true,
      photos: { orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] },
      _count: { select: { reports: true, offers: true } },
    },
  });
  if (!listing) throw new HttpError(404, "Listing not found");
  const openReportCount = await prisma.marketplaceReport.count({
    where: { listingId: listing.id, status: "open" },
  });
  const photos = listing.photos.map(serializeMarketplacePhoto);
  return {
    id: listing.id,
    title: listing.title,
    description: listing.description,
    priceCents: listing.priceCents,
    category: listing.category,
    condition: listing.condition,
    country: listing.country,
    county: listing.county,
    city: listing.city,
    status: listing.status,
    photoCount: listing.photos.length,
    reportCount: listing._count.reports,
    openReportCount,
    offerCount: listing._count.offers,
    createdAt: listing.createdAt.toISOString(),
    updatedAt: listing.updatedAt.toISOString(),
    seller: {
      id: listing.seller.id,
      name: listing.seller.name,
      email: listing.seller.email,
      city: listing.seller.city,
      country: listing.seller.country,
      suspended: listing.seller.suspended,
    },
    photos,
    coverPhoto: photos.find((photo) => photo.isCover) || photos[0] || null,
  };
}

export async function serializeAdminMarketplaceReport(reportId: string): Promise<AdminMarketplaceReportDto> {
  const report = await prisma.marketplaceReport.findUnique({
    where: { id: reportId },
    include: { reporter: true, listing: { include: { seller: true } } },
  });
  if (!report) throw new HttpError(404, "Marketplace report not found");
  return {
    id: report.id,
    reason: report.reason,
    details: report.details,
    status: report.status,
    createdAt: report.createdAt.toISOString(),
    legalHold: Boolean(
      await prisma.marketplaceListingPhoto.count({ where: { listingId: report.listingId, legalHold: true } }),
    ),
    reporter: { id: report.reporter.id, name: report.reporter.name, email: report.reporter.email },
    listing: {
      id: report.listing.id,
      title: report.listing.title,
      status: report.listing.status,
      city: report.listing.city,
      county: report.listing.county,
    },
    seller: {
      id: report.listing.seller.id,
      name: report.listing.seller.name,
      email: report.listing.seller.email,
      suspended: report.listing.seller.suspended,
    },
  };
}

export async function suspendAccount(opts: {
  adminId: string;
  userId: string;
  reason: string;
  action?: string;
}) {
  const user = await prisma.user.findUnique({ where: { id: opts.userId } });
  if (!user) throw new HttpError(404, "User not found");
  if (user.id === opts.adminId) throw new HttpError(400, "You cannot suspend your own owner account");
  if (user.isAdmin) throw new HttpError(400, "Admin accounts cannot be suspended from moderation");
  await prisma.user.update({
    where: { id: user.id },
    data: {
      suspended: true,
      suspendedAt: new Date(),
      suspendedReason: opts.reason,
    },
  });
  await writeAuditLog({
    actorId: opts.adminId,
    action: opts.action || "suspend_user",
    targetType: "user",
    targetId: user.id,
    details: opts.reason,
  });
  return user;
}

export async function hideDatingProfile(adminId: string, profileId: string, hidden: boolean) {
  const profile = await prisma.datingProfile.findUnique({
    where: { id: profileId },
    include: { user: true },
  });
  if (!profile) throw new HttpError(404, "Dating profile not found");
  await prisma.datingProfile.update({
    where: { id: profile.id },
    data: { active: !hidden },
  });
  await writeAuditLog({
    actorId: adminId,
    action: hidden ? "hide_dating_profile" : "unhide_dating_profile",
    targetType: "dating_profile",
    targetId: profile.id,
    details: `${hidden ? "Hid" : "Unhid"} Dating profile for ${profile.user.email}`,
  });
  return serializeAdminDatingProfile(profile.id);
}

export async function deleteDatingProfileAsAdmin(adminId: string, profileId: string) {
  const profile = await prisma.datingProfile.findUnique({
    where: { id: profileId },
    include: { photos: true, user: true },
  });
  if (!profile) throw new HttpError(404, "Dating profile not found");
  for (const photo of profile.photos) {
    await deleteStoredPhoto(photo.filePath);
  }
  await prisma.datingPhoto.deleteMany({ where: { profileId: profile.id } });
  await prisma.datingAction.deleteMany({
    where: { OR: [{ fromUserId: profile.userId }, { toUserId: profile.userId }] },
  });
  await prisma.datingReport.deleteMany({
    where: { OR: [{ reporterId: profile.userId }, { reportedId: profile.userId }] },
  });
  await prisma.datingBlock.deleteMany({
    where: { OR: [{ blockerId: profile.userId }, { blockedId: profile.userId }] },
  });
  await prisma.datingProfile.delete({ where: { id: profile.id } });
  await writeAuditLog({
    actorId: adminId,
    action: "delete_dating_profile",
    targetType: "dating_profile",
    targetId: profile.id,
    details: `Deleted Dating profile for ${profile.user.email}`,
  });
}

export async function removeDatingPhotoAsAdmin(adminId: string, photoId: string) {
  const photo = await prisma.datingPhoto.findUnique({
    where: { id: photoId },
    include: { profile: { include: { user: true } } },
  });
  if (!photo) throw new HttpError(404, "Photo not found");
  await deleteDatingPhoto(photo.profile.userId, photo.id);
  await writeAuditLog({
    actorId: adminId,
    action: "remove_dating_photo",
    targetType: "dating_photo",
    targetId: photo.id,
    details: `Removed a Dating photo from ${photo.profile.user.email}`,
  });
  return serializeAdminDatingProfile(photo.profile.id);
}

export async function setMarketplaceListingStatus(opts: {
  adminId: string;
  listingId: string;
  status: "removed" | "sold" | "active" | "draft" | "pending";
  action: string;
  details: string;
}) {
  const listing = await prisma.marketplaceListing.findUnique({
    where: { id: opts.listingId },
    include: { seller: true, photos: true },
  });
  if (!listing) throw new HttpError(404, "Listing not found");
  await prisma.marketplaceListing.update({
    where: { id: listing.id },
    data: { status: opts.status },
  });
  await writeAuditLog({
    actorId: opts.adminId,
    action: opts.action,
    targetType: "marketplace_listing",
    targetId: listing.id,
    details: opts.details || `${opts.action} ${listing.title} (${listing.seller.email})`,
  });
  return serializeAdminMarketplaceListing(listing.id);
}

export async function restoreMarketplaceListing(adminId: string, listingId: string) {
  const listing = await prisma.marketplaceListing.findUnique({
    where: { id: listingId },
    include: { photos: true, seller: true },
  });
  if (!listing) throw new HttpError(404, "Listing not found");
  if (listing.status !== "removed") throw new HttpError(400, "Only removed listings can be restored");
  const status = listing.photos.length >= 3 ? "active" : "draft";
  return setMarketplaceListingStatus({
    adminId,
    listingId,
    status,
    action: "restore_marketplace_listing",
    details: `Restored listing ${listing.title} as ${status}`,
  });
}

export async function resolveDatingReport(opts: {
  adminId: string;
  reportId: string;
  action: "resolve" | "dismiss" | "hide_profile" | "suspend_user";
}) {
  const report = await prisma.datingReport.findUnique({
    where: { id: opts.reportId },
    include: { reported: { include: { datingProfile: true } } },
  });
  if (!report) throw new HttpError(404, "Dating report not found");
  if (opts.action === "hide_profile") {
    if (!report.reported.datingProfile) throw new HttpError(404, "Dating profile not found");
    await hideDatingProfile(opts.adminId, report.reported.datingProfile.id, true);
  }
  if (opts.action === "suspend_user") {
    await suspendAccount({
      adminId: opts.adminId,
      userId: report.reportedId,
      reason: `Suspended after Dating report ${report.id}`,
    });
  }
  const status = opts.action === "dismiss" ? "dismissed" : "resolved";
  await prisma.datingReport.update({ where: { id: report.id }, data: { status } });
  if (opts.action === "hide_profile" || opts.action === "suspend_user") {
    await prisma.datingReport.updateMany({
      where: { reportedId: report.reportedId, status: "open" },
      data: { status: "resolved" },
    });
  }
  await writeAuditLog({
    actorId: opts.adminId,
    action: `dating_report_${opts.action}`,
    targetType: "dating_report",
    targetId: report.id,
    details: `${opts.action.replaceAll("_", " ")} Dating report against ${report.reported.email}`,
  });
  return serializeAdminDatingReport(report.id);
}

export async function resolveMarketplaceReport(opts: {
  adminId: string;
  reportId: string;
  action: "resolve" | "dismiss" | "remove_listing" | "suspend_seller";
}) {
  const report = await prisma.marketplaceReport.findUnique({
    where: { id: opts.reportId },
    include: { listing: { include: { seller: true } } },
  });
  if (!report) throw new HttpError(404, "Marketplace report not found");
  if (opts.action === "remove_listing") {
    await setMarketplaceListingStatus({
      adminId: opts.adminId,
      listingId: report.listingId,
      status: "removed",
      action: "remove_marketplace_listing",
      details: `Removed listing ${report.listing.title} after report ${report.id}`,
    });
  }
  if (opts.action === "suspend_seller") {
    await suspendAccount({
      adminId: opts.adminId,
      userId: report.listing.sellerId,
      reason: `Suspended after Marketplace report ${report.id}`,
    });
  }
  const status = opts.action === "dismiss" ? "dismissed" : "resolved";
  await prisma.marketplaceReport.update({
    where: { id: report.id },
    data: {
      status,
      resolution: opts.action,
      resolvedAt: new Date(),
      resolvedById: opts.adminId,
    },
  });
  if (opts.action === "remove_listing" || opts.action === "suspend_seller") {
    await prisma.marketplaceReport.updateMany({
      where: { listingId: report.listingId, status: "open" },
      data: { status: "resolved", resolution: opts.action, resolvedAt: new Date(), resolvedById: opts.adminId },
    });
  }
  const { releaseListingLegalHoldIfClear } = await import("./buySell.js");
  await releaseListingLegalHoldIfClear(report.listingId);
  await writeAuditLog({
    actorId: opts.adminId,
    action: `marketplace_report_${opts.action}`,
    targetType: "marketplace_report",
    targetId: report.id,
    details: `${opts.action.replaceAll("_", " ")} Marketplace report on ${report.listing.title}`,
  });
  return serializeAdminMarketplaceReport(report.id);
}

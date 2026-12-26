import { prisma } from "../db.js";
import { writeAuditLog } from "./audit.js";
import { HttpError } from "./http.js";
import { removePhotoFile } from "./photos.js";
import { deleteStoredPhoto } from "./storage.js";

export async function permanentlyDeleteJob(
  adminId: string,
  jobId: string,
  audit?: { action?: string; targetType?: string; details?: string },
) {
  const job = await prisma.job.findUnique({
    where: { id: jobId },
    include: { photos: true },
  });
  if (!job) throw new HttpError(404, "Job not found");

  for (const photo of job.photos) {
    await removePhotoFile(photo.filePath);
  }

  await prisma.review.deleteMany({ where: { jobId: job.id } });
  await prisma.message.deleteMany({ where: { jobId: job.id } });
  await prisma.offer.deleteMany({ where: { jobId: job.id } });
  await prisma.jobPhoto.deleteMany({ where: { jobId: job.id } });
  await prisma.dispute.deleteMany({ where: { jobId: job.id } });
  await prisma.jobPayment.deleteMany({ where: { jobId: job.id } });
  await prisma.job.delete({ where: { id: job.id } });

  await writeAuditLog({
    actorId: adminId,
    action: audit?.action || "delete_job",
    targetType: audit?.targetType || "job",
    targetId: job.id,
    details: audit?.details || `Permanently deleted job ${job.title}`,
  });
}

export async function permanentlyDeleteMarketplaceListing(adminId: string, listingId: string) {
  const listing = await prisma.marketplaceListing.findUnique({
    where: { id: listingId },
    include: { photos: true, seller: true },
  });
  if (!listing) throw new HttpError(404, "Listing not found");

  for (const photo of listing.photos) {
    await deleteStoredPhoto(photo.filePath);
  }

  await prisma.marketplaceReview.deleteMany({ where: { listingId: listing.id } });
  await prisma.marketplaceDispute.deleteMany({ where: { listingId: listing.id } });
  await prisma.marketplacePayment.deleteMany({ where: { listingId: listing.id } });
  await prisma.marketplaceOrder.deleteMany({ where: { listingId: listing.id } });
  await prisma.marketplaceMeetup.deleteMany({ where: { listingId: listing.id } });
  await prisma.marketplaceMessage.deleteMany({ where: { listingId: listing.id } });
  await prisma.marketplaceOffer.deleteMany({ where: { listingId: listing.id } });
  await prisma.marketplaceSave.deleteMany({ where: { listingId: listing.id } });
  await prisma.marketplaceReport.deleteMany({ where: { listingId: listing.id } });
  await prisma.marketplaceListingPhoto.deleteMany({ where: { listingId: listing.id } });
  await prisma.marketplaceListing.delete({ where: { id: listing.id } });

  await writeAuditLog({
    actorId: adminId,
    action: "delete_marketplace_listing",
    targetType: "marketplace_listing",
    targetId: listing.id,
    details: `Permanently deleted listing ${listing.title} (${listing.seller.email})`,
  });
}

export async function permanentlyDeleteJobPhoto(adminId: string, photoId: string) {
  const photo = await prisma.jobPhoto.findUnique({
    where: { id: photoId },
    include: { job: true, uploadedBy: true },
  });
  if (!photo) throw new HttpError(404, "Photo not found");
  await removePhotoFile(photo.filePath);
  await prisma.jobPhoto.delete({ where: { id: photo.id } });
  await writeAuditLog({
    actorId: adminId,
    action: "delete_photo",
    targetType: "photo",
    targetId: photo.id,
    details: `Permanently deleted photo uploaded by ${photo.uploadedBy.name} for ${photo.job.title}`,
  });
}

export async function deleteJobMessage(adminId: string, messageId: string) {
  const message = await prisma.message.findUnique({
    where: { id: messageId },
    include: { job: true, sender: true },
  });
  if (!message) throw new HttpError(404, "Message not found");
  await prisma.message.delete({ where: { id: message.id } });
  await writeAuditLog({
    actorId: adminId,
    action: "delete_message",
    targetType: "message",
    targetId: message.id,
    details: `Deleted a message from ${message.sender.email} on ${message.job.title}`,
  });
}

export async function deleteJobOffer(adminId: string, offerId: string) {
  const offer = await prisma.offer.findUnique({
    where: { id: offerId },
    include: { job: true, helper: true },
  });
  if (!offer) throw new HttpError(404, "Offer not found");
  await prisma.offer.delete({ where: { id: offer.id } });
  await writeAuditLog({
    actorId: adminId,
    action: "delete_offer",
    targetType: "offer",
    targetId: offer.id,
    details: `Deleted offer from ${offer.helper.email} on ${offer.job.title}`,
  });
}

export async function deleteDisputeRecord(adminId: string, disputeId: string) {
  const dispute = await prisma.dispute.findUnique({
    where: { id: disputeId },
    include: { job: true },
  });
  if (!dispute) throw new HttpError(404, "Dispute not found");
  await prisma.dispute.delete({ where: { id: dispute.id } });
  await writeAuditLog({
    actorId: adminId,
    action: "delete_dispute",
    targetType: "dispute",
    targetId: dispute.id,
    details: `Permanently deleted dispute on ${dispute.job.title}`,
  });
}

export async function deleteDatingReportRecord(adminId: string, reportId: string) {
  const report = await prisma.datingReport.findUnique({
    where: { id: reportId },
    include: { reporter: true, reported: true },
  });
  if (!report) throw new HttpError(404, "Dating report not found");
  await prisma.datingReport.delete({ where: { id: report.id } });
  await writeAuditLog({
    actorId: adminId,
    action: "delete_dating_report",
    targetType: "dating_report",
    targetId: report.id,
    details: `Deleted Dating report from ${report.reporter.email} about ${report.reported.email}`,
  });
}

export async function deleteMarketplaceReportRecord(adminId: string, reportId: string) {
  const report = await prisma.marketplaceReport.findUnique({
    where: { id: reportId },
    include: { reporter: true, listing: true },
  });
  if (!report) throw new HttpError(404, "Marketplace report not found");
  await prisma.marketplaceReport.delete({ where: { id: report.id } });
  await writeAuditLog({
    actorId: adminId,
    action: "delete_marketplace_report",
    targetType: "marketplace_report",
    targetId: report.id,
    details: `Deleted Marketplace report from ${report.reporter.email} on ${report.listing.title}`,
  });
}

export async function deletePlatformCategory(adminId: string, categoryId: string) {
  const category = await prisma.platformCategory.findUnique({ where: { id: categoryId } });
  if (!category) throw new HttpError(404, "Category not found");
  await prisma.platformCategory.delete({ where: { id: category.id } });
  await writeAuditLog({
    actorId: adminId,
    action: "delete_category",
    targetType: "category",
    targetId: category.id,
    details: `Permanently deleted category ${category.name}`,
  });
}

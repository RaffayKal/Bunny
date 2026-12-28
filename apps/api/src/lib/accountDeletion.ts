import bcrypt from "bcryptjs";
import type { User } from "@prisma/client";
import { prisma } from "../db.js";
import { HttpError } from "./http.js";
import { getStripe } from "./stripe.js";
import { removeDatingData } from "./dating.js";
import { removePhotoFile } from "./photos.js";
import { deleteStoredPhoto } from "./storage.js";
import { removeVerificationData } from "./verificationReview.js";
import { writeSecurityAudit } from "./security.js";

export const DELETED_EMAIL_DOMAIN = "deleted.bunny.invalid";
export const ACCOUNT_DELETE_CONFIRMATION = "DELETE";

const ACTIVE_JOB_STATUSES = ["pending_acceptance", "hired", "in_progress", "awaiting_signoff", "disputed"];
const HELD_PAYMENT_STATUSES = ["held", "held_in_escrow", "authorized", "pending", "disputed"];
const ACTIVE_MARKETPLACE_ORDER_STATUSES = ["funded", "shipped", "handed_off", "awaiting_signoff", "disputed"];
const HELD_MARKETPLACE_PAYMENT_STATUSES = ["held", "held_in_escrow", "authorized", "pending", "disputed"];

export function isDeletedAccount(user: Pick<User, "email">) {
  return user.email.endsWith(`@${DELETED_EMAIL_DOMAIN}`);
}

export async function assertAccountCanBeDeleted(user: User) {
  if (user.isAdmin) {
    throw new HttpError(409, "Admin accounts cannot be deleted from the app", "ACCOUNT_DELETE_BLOCKED");
  }
  if (user.legalHold) {
    throw new HttpError(409, "This account is on legal hold and cannot be deleted", "ACCOUNT_DELETE_BLOCKED");
  }

  const [activeJobs, openDisputes, heldPayments, reservedMeetups, openMarketplaceDisputes, heldMarketplacePayments, activeMarketplaceOrders] = await Promise.all([
    prisma.job.count({
      where: {
        status: { in: ACTIVE_JOB_STATUSES },
        OR: [{ posterId: user.id }, { hiredHelperId: user.id }],
      },
    }),
    prisma.dispute.count({
      where: {
        status: "open",
        OR: [{ hirerId: user.id }, { job: { hiredHelperId: user.id } }],
      },
    }),
    prisma.jobPayment.count({
      where: {
        status: { in: HELD_PAYMENT_STATUSES },
        OR: [{ hirerId: user.id }, { workerId: user.id }],
      },
    }),
    prisma.marketplaceMeetup.count({
      where: {
        status: "reserved",
        OR: [{ buyerId: user.id }, { sellerId: user.id }],
      },
    }),
    prisma.marketplaceDispute.count({
      where: {
        status: "open",
        OR: [{ openedById: user.id }, { order: { OR: [{ buyerId: user.id }, { sellerId: user.id }] } }],
      },
    }),
    prisma.marketplacePayment.count({
      where: {
        status: { in: HELD_MARKETPLACE_PAYMENT_STATUSES },
        OR: [{ buyerId: user.id }, { sellerId: user.id }],
      },
    }),
    prisma.marketplaceOrder.count({
      where: {
        status: { in: ACTIVE_MARKETPLACE_ORDER_STATUSES },
        OR: [{ buyerId: user.id }, { sellerId: user.id }],
      },
    }),
  ]);

  if (
    activeJobs ||
    openDisputes ||
    heldPayments ||
    reservedMeetups ||
    openMarketplaceDisputes ||
    heldMarketplacePayments ||
    activeMarketplaceOrders
  ) {
    throw new HttpError(
      409,
      "You cannot delete your account while a payment or payout is still pending to send or receive, or while a payment dispute is open. Resolve those payment issues first.",
      "ACCOUNT_DELETE_BLOCKED",
    );
  }
}

async function cancelStripeMembership(user: User) {
  if (!user.stripeSubscriptionId) return;
  const stripe = getStripe();
  if (!stripe) return;
  try {
    await stripe.subscriptions.cancel(user.stripeSubscriptionId);
  } catch (error) {
    const code = typeof error === "object" && error && "code" in error ? String((error as { code?: string }).code) : "";
    const message = error instanceof Error ? error.message : "";
    if (
      code === "resource_missing" ||
      /no such subscription/i.test(message) ||
      /already canceled/i.test(message) ||
      /already cancelled/i.test(message)
    ) {
      return;
    }
    throw error;
  }
}

async function hasHistoricalRecords(userId: string) {
  const [payments, photos, disputes, jobs, messages, reviews, marketplaceListings, marketplaceMessages, marketplaceMeetups, marketplaceOrders] = await Promise.all([
    prisma.jobPayment.count({ where: { OR: [{ hirerId: userId }, { workerId: userId }] } }),
    prisma.jobPhoto.count({ where: { uploadedById: userId } }),
    prisma.dispute.count({ where: { OR: [{ hirerId: userId }, { job: { hiredHelperId: userId } }] } }),
    prisma.job.count({
      where: {
        OR: [{ posterId: userId }, { hiredHelperId: userId }],
        status: { not: "open" },
      },
    }),
    prisma.message.count({ where: { senderId: userId } }),
    prisma.review.count({ where: { OR: [{ reviewerId: userId }, { revieweeId: userId }] } }),
    prisma.marketplaceListing.count({ where: { sellerId: userId } }),
    prisma.marketplaceMessage.count({ where: { OR: [{ senderId: userId }, { recipientId: userId }] } }),
    prisma.marketplaceMeetup.count({ where: { OR: [{ buyerId: userId }, { sellerId: userId }] } }),
    prisma.marketplaceOrder.count({ where: { OR: [{ buyerId: userId }, { sellerId: userId }] } }),
  ]);
  return payments + photos + disputes + jobs + messages + reviews + marketplaceListings + marketplaceMessages + marketplaceMeetups + marketplaceOrders > 0;
}

async function removeOpenListings(userId: string) {
  await prisma.job.deleteMany({ where: { posterId: userId, status: "open" } });
  await prisma.offer.deleteMany({ where: { helperId: userId } });
  await prisma.helperService.deleteMany({ where: { userId } });
  await prisma.favorite.deleteMany({ where: { OR: [{ hirerId: userId }, { helperId: userId }] } });
  await prisma.hireInterest.deleteMany({ where: { OR: [{ hirerId: userId }, { helperId: userId }] } });
  await removeDatingData(userId);
  await prisma.marketplaceSave.deleteMany({ where: { userId } });
  await prisma.marketplaceOffer.deleteMany({ where: { buyerId: userId } });
  await prisma.marketplaceMessage.deleteMany({ where: { OR: [{ senderId: userId }, { recipientId: userId }] } });
  await prisma.marketplaceReport.deleteMany({ where: { reporterId: userId } });
  await prisma.marketplaceReview.deleteMany({ where: { OR: [{ reviewerId: userId }, { revieweeId: userId }] } });
  await prisma.marketplaceMeetup.deleteMany({ where: { OR: [{ buyerId: userId }, { sellerId: userId }] } });
  await prisma.marketplaceBlock.deleteMany({ where: { OR: [{ blockerId: userId }, { blockedId: userId }] } });
  await prisma.marketplaceListing.deleteMany({ where: { sellerId: userId } });
  await prisma.savedPaymentMethod.deleteMany({ where: { userId } });
  await prisma.authToken.deleteMany({ where: { userId } });
  await prisma.socialAccount.deleteMany({ where: { userId } });
  await prisma.notificationDismissal.deleteMany({ where: { userId } });
  await prisma.partnerInquiry.updateMany({ where: { userId }, data: { userId: null } });
  await prisma.opsEscalation.updateMany({ where: { userId }, data: { userId: null } });
  await removeVerificationData(userId);
}

async function anonymizeUser(user: User) {
  await prisma.message.updateMany({
    where: { senderId: user.id },
    data: { body: "[deleted]" },
  });
  await prisma.review.updateMany({
    where: { reviewerId: user.id },
    data: { comment: "" },
  });
  await prisma.user.update({
    where: { id: user.id },
    data: {
      email: `deleted+${user.id}@${DELETED_EMAIL_DOMAIN}`,
      passwordHash: await bcrypt.hash(`deleted-${user.id}-${Date.now()}`, 10),
      name: "Deleted user",
      city: "",
      postalCode: "",
      bio: "",
      skills: "[]",
      offerServices: false,
      availability: "",
      serviceExperience: "",
      membershipStatus: "canceled",
      membershipSource: null,
      stripeCustomerId: null,
      stripeSubscriptionId: null,
      stripeConnectAccountId: null,
      payoutAccountStatus: "none",
      payoutCashtag: "",
      payoutBankNickname: "",
      payoutBankName: "",
      payoutAccountType: "",
      payoutLast4: "",
      payoutCountry: "",
      payoutRail: "",
      payoutBankToken: "",
      availableToday: false,
      bringsOwnTools: false,
      hasTruckVan: false,
      checkrCandidateId: null,
      checkrReportId: null,
      storeBillingAppUserId: null,
      stripeIdentitySessionId: null,
      emailVerified: false,
      emailVerifiedAt: null,
      verifiedBadge: false,
    },
  });
  await removeVerificationData(user.id);
}

export async function deleteUserAccount(user: User) {
  await assertAccountCanBeDeleted(user);
  await writeSecurityAudit({
    actorId: user.id,
    action: "account_deletion",
    targetType: "user",
    targetId: user.id,
    details: "User requested account deletion.",
  });
  await cancelStripeMembership(user);
  await removeOpenListings(user.id);

  if (await hasHistoricalRecords(user.id)) {
    await anonymizeUser(user);
    return { mode: "anonymized" as const };
  }

  await prisma.user.delete({ where: { id: user.id } });
  return { mode: "deleted" as const };
}

async function deleteStoredFiles(paths: string[]) {
  for (const filePath of paths) {
    await deleteStoredPhoto(filePath);
  }
}

export async function permanentlyDeleteUserAccount(user: User) {
  if (user.isAdmin) {
    throw new HttpError(403, "Owner and admin accounts cannot be deleted", "ACCOUNT_DELETE_BLOCKED");
  }
  await assertAccountCanBeDeleted(user);

  await cancelStripeMembership(user);

  const jobPhotos = await prisma.jobPhoto.findMany({
    where: {
      OR: [{ uploadedById: user.id }, { job: { posterId: user.id } }],
    },
    select: { filePath: true },
  });
  for (const photo of jobPhotos) {
    await removePhotoFile(photo.filePath);
  }
  await prisma.jobPhoto.deleteMany({
    where: {
      OR: [{ uploadedById: user.id }, { job: { posterId: user.id } }],
    },
  });

  const marketplacePhotos = await prisma.marketplaceListingPhoto.findMany({
    where: {
      OR: [{ uploadedById: user.id }, { listing: { sellerId: user.id } }],
    },
    select: { filePath: true },
  });
  await deleteStoredFiles(marketplacePhotos.map((photo) => photo.filePath));

  await removeDatingData(user.id);

  await prisma.review.deleteMany({
    where: { OR: [{ reviewerId: user.id }, { revieweeId: user.id }] },
  });
  await prisma.message.deleteMany({ where: { senderId: user.id } });
  await prisma.offer.deleteMany({ where: { helperId: user.id } });
  await prisma.jobPayment.deleteMany({
    where: { OR: [{ hirerId: user.id }, { workerId: user.id }] },
  });
  await prisma.dispute.deleteMany({ where: { hirerId: user.id } });

  const postedJobIds = (
    await prisma.job.findMany({
      where: { posterId: user.id },
      select: { id: true },
    })
  ).map((job) => job.id);
  if (postedJobIds.length) {
    await prisma.review.deleteMany({ where: { jobId: { in: postedJobIds } } });
    await prisma.message.deleteMany({ where: { jobId: { in: postedJobIds } } });
    await prisma.offer.deleteMany({ where: { jobId: { in: postedJobIds } } });
    await prisma.jobPayment.deleteMany({ where: { jobId: { in: postedJobIds } } });
    await prisma.dispute.deleteMany({ where: { jobId: { in: postedJobIds } } });
    await prisma.jobPhoto.deleteMany({ where: { jobId: { in: postedJobIds } } });
    await prisma.job.deleteMany({ where: { id: { in: postedJobIds } } });
  }

  await prisma.job.updateMany({
    where: {
      hiredHelperId: user.id,
      status: { notIn: ["completed", "cancelled", "no_show"] },
    },
    data: { hiredHelperId: null, status: "cancelled", cancelledBy: "admin" },
  });
  await prisma.job.updateMany({
    where: { hiredHelperId: user.id },
    data: { hiredHelperId: null },
  });

  await prisma.marketplaceMessage.deleteMany({
    where: { OR: [{ senderId: user.id }, { recipientId: user.id }] },
  });
  await prisma.marketplaceOffer.deleteMany({ where: { buyerId: user.id } });
  await prisma.marketplaceSave.deleteMany({ where: { userId: user.id } });
  await prisma.marketplaceReport.deleteMany({ where: { reporterId: user.id } });
  await prisma.marketplaceListingPhoto.deleteMany({
    where: { OR: [{ uploadedById: user.id }, { listing: { sellerId: user.id } }] },
  });
  await prisma.marketplaceListing.deleteMany({ where: { sellerId: user.id } });

  await prisma.favorite.deleteMany({
    where: { OR: [{ hirerId: user.id }, { helperId: user.id }] },
  });
  await prisma.hireInterest.deleteMany({
    where: { OR: [{ hirerId: user.id }, { helperId: user.id }] },
  });
  await prisma.helperService.deleteMany({ where: { userId: user.id } });
  await prisma.savedPaymentMethod.deleteMany({ where: { userId: user.id } });
  await prisma.membershipPayment.deleteMany({ where: { userId: user.id } });
  await prisma.authToken.deleteMany({ where: { userId: user.id } });
  await prisma.socialAccount.deleteMany({ where: { userId: user.id } });
  await prisma.datingAction.deleteMany({
    where: { OR: [{ fromUserId: user.id }, { toUserId: user.id }] },
  });
  await prisma.datingReport.deleteMany({
    where: { OR: [{ reporterId: user.id }, { reportedId: user.id }] },
  });
  await prisma.datingBlock.deleteMany({
    where: { OR: [{ blockerId: user.id }, { blockedId: user.id }] },
  });
  await prisma.datingProfile.deleteMany({ where: { userId: user.id } });
  await prisma.opsEscalation.updateMany({ where: { userId: user.id }, data: { userId: null } });
  await removeVerificationData(user.id);

  await prisma.user.delete({ where: { id: user.id } });
  return { mode: "deleted" as const };
}

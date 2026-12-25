import bcrypt from "bcryptjs";
import type { User } from "@prisma/client";
import { prisma } from "../db.js";
import { HttpError } from "./http.js";
import { getStripe } from "./stripe.js";
import { removeDatingData } from "./dating.js";

export const DELETED_EMAIL_DOMAIN = "deleted.bunny.invalid";
export const ACCOUNT_DELETE_CONFIRMATION = "DELETE";

const ACTIVE_JOB_STATUSES = ["pending_acceptance", "hired", "in_progress", "awaiting_signoff", "disputed"];
const HELD_PAYMENT_STATUSES = ["held", "held_in_escrow", "authorized", "disputed"];

export function isDeletedAccount(user: Pick<User, "email">) {
  return user.email.endsWith(`@${DELETED_EMAIL_DOMAIN}`);
}

export async function assertAccountCanBeDeleted(user: User) {
  if (user.isAdmin) {
    throw new HttpError(409, "Admin accounts cannot be deleted from the app", "ACCOUNT_DELETE_BLOCKED");
  }

  const [activeJobs, openDisputes, heldPayments] = await Promise.all([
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
  ]);

  if (activeJobs || openDisputes || heldPayments) {
    throw new HttpError(
      409,
      "Finish or cancel active jobs, resolve open disputes, and settle Protected Payments before deleting your account",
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
  const [payments, photos, disputes, jobs, messages, reviews, marketplaceListings, marketplaceMessages] = await Promise.all([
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
  ]);
  return payments + photos + disputes + jobs + messages + reviews + marketplaceListings + marketplaceMessages > 0;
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
  await prisma.marketplaceListing.deleteMany({ where: { sellerId: userId } });
  await prisma.savedPaymentMethod.deleteMany({ where: { userId } });
  await prisma.authToken.deleteMany({ where: { userId } });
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
    },
  });
}

export async function deleteUserAccount(user: User) {
  await assertAccountCanBeDeleted(user);
  await cancelStripeMembership(user);
  await removeOpenListings(user.id);

  if (await hasHistoricalRecords(user.id)) {
    await anonymizeUser(user);
    return { mode: "anonymized" as const };
  }

  await prisma.user.delete({ where: { id: user.id } });
  return { mode: "deleted" as const };
}

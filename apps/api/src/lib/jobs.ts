import type { Job, Offer, User } from "@prisma/client";
import type { OfferDto, OfferStatus } from "@bunny/shared";
import { prisma } from "../db.js";
import { isMembershipActive, toPublicUser } from "./users.js";

export async function serializeJob(
  job: Job & { poster: User; hiredHelper: User | null; _count?: { offers: number }; offers?: Offer[] },
  viewerId?: string | null,
  opts?: { isAdmin?: boolean },
) {
  const offerCount =
    job._count?.offers ??
    job.offers?.length ??
    (await prisma.offer.count({ where: { jobId: job.id, status: "pending" } }));
  const showPin = Boolean(viewerId && viewerId === job.posterId && job.checkInPin);
  const canSeeAddress =
    Boolean(opts?.isAdmin) ||
    Boolean(viewerId && viewerId === job.posterId) ||
    Boolean(viewerId && viewerId === job.hiredHelperId && job.hiredHelper && isMembershipActive(job.hiredHelper));
  return {
    id: job.id,
    title: job.title,
    category: job.category,
    categoryGroup: job.categoryGroup,
    isCustomRequest: job.isCustomRequest,
    description: job.description,
    country: job.country,
    city: job.city,
    county: job.county,
    neighborhood: job.neighborhood,
    postalCode: job.postalCode,
    address: canSeeAddress ? job.address : "",
    preferredDate: job.preferredDate,
    preferredTime: job.preferredTime,
    budgetType: job.budgetType,
    budgetAmount: job.budgetAmount,
    hours: job.hours,
    currency: job.currency,
    agreedAmount: job.agreedAmount,
    status: job.status,
    createdAt: job.createdAt.toISOString(),
    poster: await toPublicUser(job.poster),
    hiredHelper: job.hiredHelper ? await toPublicUser(job.hiredHelper) : null,
    offerCount,
    checkInPin: showPin ? job.checkInPin : null,
    checkedInAt: job.checkedInAt?.toISOString() ?? null,
    acceptedAt: job.acceptedAt?.toISOString() ?? null,
    completionNote: job.completionNote,
    signOffDeadline: job.signOffDeadline?.toISOString() ?? null,
    cancelledBy: job.cancelledBy,
    noShow: job.noShow,
    bunnyFee: 0,
  };
}

export async function serializeOffer(offer: Offer & { helper: User }): Promise<OfferDto> {
  return {
    id: offer.id,
    jobId: offer.jobId,
    message: offer.message,
    rateNote: offer.rateNote,
    proposedAmount: offer.proposedAmount,
    status: offer.status as OfferStatus,
    createdAt: offer.createdAt.toISOString(),
    helper: await toPublicUser(offer.helper),
  };
}

export function generateCheckInPin() {
  return String(Math.floor(1000 + Math.random() * 9000));
}

import crypto from "node:crypto";
import type { MarketplaceMeetup, User } from "@prisma/client";
import type { MarketplaceMeetupDto, MarketplaceReviewDto } from "@bunny/shared";
import { prisma } from "../db.js";
import { HttpError } from "./http.js";

export function generateHandoffPin() {
  return String(crypto.randomInt(1000, 10000));
}

export async function isMarketplaceBlocked(viewerId: string, otherId: string) {
  if (!viewerId || !otherId || viewerId === otherId) return false;
  const block = await prisma.marketplaceBlock.findFirst({
    where: {
      OR: [
        { blockerId: viewerId, blockedId: otherId },
        { blockerId: otherId, blockedId: viewerId },
      ],
    },
  });
  return Boolean(block);
}

export async function assertMarketplaceNotBlocked(viewerId: string, otherId: string) {
  if (await isMarketplaceBlocked(viewerId, otherId)) {
    throw new HttpError(403, "You cannot message or reserve with this member", "MARKETPLACE_BLOCKED");
  }
}

export async function verifiedHandoffCounts(sellerIds: string[]) {
  const unique = [...new Set(sellerIds.filter(Boolean))];
  if (!unique.length) return new Map<string, number>();
  const rows = await prisma.marketplaceMeetup.groupBy({
    by: ["sellerId"],
    where: { sellerId: { in: unique }, status: "completed" },
    _count: { _all: true },
  });
  return new Map(rows.map((row) => [row.sellerId, row._count._all]));
}

export function serializeMeetup(
  meetup: MarketplaceMeetup & { buyer: Pick<User, "id" | "name">; seller: Pick<User, "id" | "name"> },
  viewerId?: string | null,
): MarketplaceMeetupDto {
  const showPin = Boolean(viewerId && viewerId === meetup.buyerId && meetup.status === "reserved" && meetup.handoffPin);
  return {
    id: meetup.id,
    listingId: meetup.listingId,
    buyerId: meetup.buyerId,
    sellerId: meetup.sellerId,
    amountCents: meetup.amountCents,
    status: meetup.status,
    handoffPin: showPin ? meetup.handoffPin : null,
    handedOffAt: meetup.handedOffAt?.toISOString() ?? null,
    createdAt: meetup.createdAt.toISOString(),
    buyer: { id: meetup.buyer.id, name: meetup.buyer.name },
    seller: { id: meetup.seller.id, name: meetup.seller.name },
  };
}

export function serializeMarketplaceReview(review: {
  id: string;
  meetupId: string | null;
  listingId: string;
  rating: number;
  comment: string;
  createdAt: Date;
  reviewer: { id: string; name: string };
  reviewee: { id: string; name: string };
}): MarketplaceReviewDto {
  return {
    id: review.id,
    meetupId: review.meetupId,
    listingId: review.listingId,
    rating: review.rating,
    comment: review.comment,
    createdAt: review.createdAt.toISOString(),
    reviewer: { id: review.reviewer.id, name: review.reviewer.name },
    reviewee: { id: review.reviewee.id, name: review.reviewee.name },
  };
}

const meetupInclude = { buyer: true, seller: true } as const;

export async function loadActiveMeetupForListing(listingId: string) {
  return prisma.marketplaceMeetup.findFirst({
    where: { listingId, status: { in: ["reserved", "completed"] } },
    include: meetupInclude,
    orderBy: { createdAt: "desc" },
  });
}

export async function reserveMarketplaceMeetup(opts: {
  listingId: string;
  buyer: User;
  amountCents?: number;
  offerId?: string;
}) {
  const listing = await prisma.marketplaceListing.findUnique({ where: { id: opts.listingId } });
  if (!listing || listing.status === "draft" || listing.status === "removed") {
    throw new HttpError(404, "Listing not found");
  }
  if (listing.sellerId === opts.buyer.id) throw new HttpError(400, "You cannot reserve your own listing");
  await assertMarketplaceNotBlocked(opts.buyer.id, listing.sellerId);

  const existing = await prisma.marketplaceMeetup.findFirst({
    where: { listingId: listing.id, status: "reserved" },
    include: meetupInclude,
  });
  const protectedOrder = await prisma.marketplaceOrder.findFirst({
    where: { listingId: listing.id, status: { notIn: ["cancelled", "refunded"] } },
  });
  if (protectedOrder) throw new HttpError(400, "This item already has a Bunny-protected order");
  if (existing) {
    if (existing.buyerId === opts.buyer.id) return existing;
    throw new HttpError(400, "This item is already reserved for an in-person meetup");
  }
  if (listing.status === "sold") throw new HttpError(400, "This item is already sold");
  if (listing.status !== "active" && listing.status !== "pending") {
    throw new HttpError(400, "This listing is not available for an in-person meetup");
  }

  const meetup = await prisma.marketplaceMeetup.create({
    data: {
      listingId: listing.id,
      buyerId: opts.buyer.id,
      sellerId: listing.sellerId,
      offerId: opts.offerId,
      amountCents: opts.amountCents ?? listing.priceCents,
      status: "reserved",
      handoffPin: generateHandoffPin(),
    },
    include: meetupInclude,
  });
  await prisma.marketplaceListing.update({
    where: { id: listing.id },
    data: { status: "pending" },
  });
  return meetup;
}

export async function completeMarketplaceHandoff(opts: { meetupId: string; seller: User; pin: string }) {
  const meetup = await prisma.marketplaceMeetup.findUnique({
    where: { id: opts.meetupId },
    include: meetupInclude,
  });
  if (!meetup) throw new HttpError(404, "Meetup not found");
  if (meetup.sellerId !== opts.seller.id) throw new HttpError(403, "Only the seller can verify the in-person handoff");
  if (meetup.status !== "reserved") throw new HttpError(400, "This meetup is no longer waiting for handoff");
  if (opts.pin !== meetup.handoffPin) throw new HttpError(400, "That handoff PIN does not match");

  const updated = await prisma.marketplaceMeetup.update({
    where: { id: meetup.id },
    data: { status: "completed", handedOffAt: new Date(), handoffPin: "" },
    include: meetupInclude,
  });
  await prisma.marketplaceListing.update({
    where: { id: meetup.listingId },
    data: { status: "sold" },
  });
  return updated;
}

export async function cancelMarketplaceMeetup(opts: { meetupId: string; user: User }) {
  const meetup = await prisma.marketplaceMeetup.findUnique({
    where: { id: opts.meetupId },
    include: meetupInclude,
  });
  if (!meetup) throw new HttpError(404, "Meetup not found");
  if (opts.user.id !== meetup.buyerId && opts.user.id !== meetup.sellerId) {
    throw new HttpError(403, "Only the buyer or seller can cancel this meetup");
  }
  if (meetup.status !== "reserved") throw new HttpError(400, "This meetup can no longer be cancelled");
  const updated = await prisma.marketplaceMeetup.update({
    where: { id: meetup.id },
    data: {
      status: "cancelled",
      cancelledBy: opts.user.id === meetup.buyerId ? "buyer" : "seller",
      handoffPin: "",
    },
    include: meetupInclude,
  });
  await prisma.marketplaceListing.update({
    where: { id: meetup.listingId },
    data: { status: "active" },
  });
  return updated;
}

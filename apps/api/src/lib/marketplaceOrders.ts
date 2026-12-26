import type { MarketplaceOrder, User } from "@prisma/client";
import { prisma } from "../db.js";
import { HttpError } from "./http.js";
import { generateHandoffPin, assertMarketplaceNotBlocked } from "./marketplaceSafety.js";
import {
  authorizeMarketplacePayment,
  freezeMarketplacePayment,
  refundMarketplacePayment,
  releaseMarketplacePayment,
  serializeMarketplacePayment,
} from "./marketplacePayments.js";
import { enableLegalHoldForListing, releaseListingLegalHoldIfClear } from "./buySell.js";
import { getSignOffWindowHours } from "./settings.js";

const orderInclude = {
  buyer: true,
  seller: true,
  payment: true,
  dispute: true,
  listing: true,
} as const;

export function serializeMarketplaceOrder(
  order: MarketplaceOrder & {
    buyer: Pick<User, "id" | "name">;
    seller: Pick<User, "id" | "name" | "payoutAccountStatus">;
    payment?: Parameters<typeof serializeMarketplacePayment>[0] | null;
    dispute?: {
      id: string;
      reason: string;
      details: string;
      status: string;
      resolution: string;
      refundAmountCents: number | null;
      createdAt: Date;
      resolvedAt: Date | null;
    } | null;
  },
  viewerId?: string | null,
) {
  const showPin = Boolean(
    viewerId && viewerId === order.buyerId && order.handoffPin && ["funded", "handed_off", "awaiting_signoff"].includes(order.status),
  );
  return {
    id: order.id,
    listingId: order.listingId,
    buyerId: order.buyerId,
    sellerId: order.sellerId,
    amountCents: order.amountCents,
    currency: order.currency,
    fulfillment: order.fulfillment,
    status: order.status,
    handoffPin: showPin ? order.handoffPin : null,
    trackingNumber: order.trackingNumber,
    carrier: order.carrier,
    shippedAt: order.shippedAt?.toISOString() ?? null,
    deliveredAt: order.deliveredAt?.toISOString() ?? null,
    handedOffAt: order.handedOffAt?.toISOString() ?? null,
    signOffDeadline: order.signOffDeadline?.toISOString() ?? null,
    createdAt: order.createdAt.toISOString(),
    buyer: { id: order.buyer.id, name: order.buyer.name },
    seller: {
      id: order.seller.id,
      name: order.seller.name,
      payoutAccountStatus: order.seller.payoutAccountStatus,
    },
    payment: order.payment ? serializeMarketplacePayment(order.payment) : null,
    dispute: order.dispute
      ? {
          id: order.dispute.id,
          reason: order.dispute.reason,
          details: order.dispute.details,
          status: order.dispute.status,
          resolution: order.dispute.resolution,
          refundAmountCents: order.dispute.refundAmountCents,
          createdAt: order.dispute.createdAt.toISOString(),
          resolvedAt: order.dispute.resolvedAt?.toISOString() ?? null,
        }
      : null,
    bunnyFeeCents: 0,
  };
}

export async function loadActiveProtectedOrder(listingId: string) {
  return prisma.marketplaceOrder.findFirst({
    where: { listingId, status: { notIn: ["cancelled", "refunded"] } },
    include: orderInclude,
    orderBy: { createdAt: "desc" },
  });
}

async function signOffDeadline() {
  return new Date(Date.now() + (await getSignOffWindowHours()) * 60 * 60 * 1000);
}

export async function maybeAutoReleaseMarketplaceOrder(orderId: string) {
  const order = await prisma.marketplaceOrder.findUnique({
    where: { id: orderId },
    include: orderInclude,
  });
  if (!order || order.status !== "awaiting_signoff") return order;
  if (!order.signOffDeadline || order.signOffDeadline.getTime() > Date.now()) return order;
  if (order.dispute?.status === "open") return order;
  return completeProtectedOrder(order.id);
}

export async function createProtectedMarketplaceOrder(opts: {
  listingId: string;
  buyer: User;
  fulfillment?: string;
  amountCents?: number;
  offerId?: string;
}) {
  const listing = await prisma.marketplaceListing.findUnique({
    where: { id: opts.listingId },
    include: { seller: true },
  });
  if (!listing || listing.status === "draft" || listing.status === "removed") {
    throw new HttpError(404, "Listing not found");
  }
  if (listing.sellerId === opts.buyer.id) throw new HttpError(400, "You cannot buy your own listing");
  await assertMarketplaceNotBlocked(opts.buyer.id, listing.sellerId);
  if (listing.status === "sold") throw new HttpError(400, "This item is already sold");

  const existing = await prisma.marketplaceOrder.findFirst({
    where: { listingId: listing.id, status: { notIn: ["cancelled", "refunded"] } },
    include: orderInclude,
  });
  if (existing) {
    if (existing.buyerId === opts.buyer.id) return existing;
    throw new HttpError(400, "This item already has a Bunny-protected order");
  }
  const reserved = await prisma.marketplaceMeetup.findFirst({
    where: { listingId: listing.id, status: "reserved" },
  });
  if (reserved) throw new HttpError(400, "This item is reserved for an in-person meetup");

  const fulfillment = opts.fulfillment || listing.fulfillment || "pickup";
  const needsPin = fulfillment !== "shipping";
  const order = await prisma.marketplaceOrder.create({
    data: {
      listingId: listing.id,
      buyerId: opts.buyer.id,
      sellerId: listing.sellerId,
      offerId: opts.offerId,
      amountCents: opts.amountCents ?? listing.priceCents,
      currency: "USD",
      fulfillment,
      status: "funded",
      handoffPin: needsPin ? generateHandoffPin() : "",
    },
  });

  try {
    await authorizeMarketplacePayment({
      orderId: order.id,
      listingId: listing.id,
      buyer: opts.buyer,
      seller: listing.seller,
      amountCents: order.amountCents,
      currency: order.currency,
    });
  } catch (error) {
    await prisma.marketplaceOrder.delete({ where: { id: order.id } });
    throw error;
  }

  await prisma.marketplaceListing.update({
    where: { id: listing.id },
    data: { status: "pending" },
  });

  return prisma.marketplaceOrder.findUniqueOrThrow({
    where: { id: order.id },
    include: orderInclude,
  });
}

export async function shipProtectedMarketplaceOrder(opts: {
  orderId: string;
  seller: User;
  trackingNumber: string;
  carrier?: string;
}) {
  const order = await prisma.marketplaceOrder.findUnique({ where: { id: opts.orderId } });
  if (!order) throw new HttpError(404, "Order not found");
  if (order.sellerId !== opts.seller.id) throw new HttpError(403, "Only the seller can add shipping details");
  if (order.status !== "funded") throw new HttpError(400, "Shipping opens after the Protected Payment is held");
  if (order.fulfillment === "pickup") throw new HttpError(400, "This order is an in-person handoff, not a shipment");
  const trackingNumber = opts.trackingNumber.trim();
  if (trackingNumber.length < 4) throw new HttpError(400, "Add a tracking number");
  return prisma.marketplaceOrder.update({
    where: { id: order.id },
    data: {
      status: "shipped",
      trackingNumber,
      carrier: opts.carrier?.trim() || "",
      shippedAt: new Date(),
    },
    include: orderInclude,
  });
}

export async function markProtectedOrderDelivered(opts: { orderId: string; user: User }) {
  const order = await prisma.marketplaceOrder.findUnique({ where: { id: opts.orderId } });
  if (!order) throw new HttpError(404, "Order not found");
  if (opts.user.id !== order.sellerId && opts.user.id !== order.buyerId) {
    throw new HttpError(403, "Only the buyer or seller can mark this order delivered");
  }
  if (!["shipped", "funded"].includes(order.status) || order.fulfillment === "pickup") {
    throw new HttpError(400, "Mark shipped before confirming delivery");
  }
  return prisma.marketplaceOrder.update({
    where: { id: order.id },
    data: {
      status: "awaiting_signoff",
      deliveredAt: new Date(),
      signOffDeadline: await signOffDeadline(),
    },
    include: orderInclude,
  });
}

export async function verifyProtectedHandoff(opts: { orderId: string; seller: User; pin: string }) {
  const order = await prisma.marketplaceOrder.findUnique({ where: { id: opts.orderId } });
  if (!order) throw new HttpError(404, "Order not found");
  if (order.sellerId !== opts.seller.id) throw new HttpError(403, "Only the seller can verify the handoff PIN");
  if (order.status !== "funded") throw new HttpError(400, "This order is no longer waiting for handoff");
  if (!order.handoffPin) throw new HttpError(400, "This protected order uses shipping, not a handoff PIN");
  if (opts.pin !== order.handoffPin) throw new HttpError(400, "That handoff PIN does not match");
  return prisma.marketplaceOrder.update({
    where: { id: order.id },
    data: {
      status: "awaiting_signoff",
      handedOffAt: new Date(),
      signOffDeadline: await signOffDeadline(),
    },
    include: orderInclude,
  });
}

export async function completeProtectedOrder(orderId: string, opts?: { allowDisputed?: boolean }) {
  const order = await prisma.marketplaceOrder.findUnique({
    where: { id: orderId },
    include: orderInclude,
  });
  if (!order) throw new HttpError(404, "Order not found");
  if (order.status === "completed") return order;
  if (order.status === "disputed" && !opts?.allowDisputed) {
    throw new HttpError(400, "This payment is frozen while a dispute is open");
  }
  if (!["awaiting_signoff", "disputed", "handed_off"].includes(order.status) && !(opts?.allowDisputed && order.status === "disputed")) {
    throw new HttpError(400, "Confirm delivery or handoff before releasing the Protected Payment");
  }
  await releaseMarketplacePayment(order.id, { allowDisputed: opts?.allowDisputed });
  await prisma.marketplaceListing.update({ where: { id: order.listingId }, data: { status: "sold" } });
  return prisma.marketplaceOrder.update({
    where: { id: order.id },
    data: { status: "completed", handoffPin: "" },
    include: orderInclude,
  });
}

export async function openMarketplaceDispute(opts: {
  orderId: string;
  user: User;
  reason: string;
  details: string;
}) {
  const order = await prisma.marketplaceOrder.findUnique({
    where: { id: opts.orderId },
    include: { payment: true, dispute: true },
  });
  if (!order) throw new HttpError(404, "Order not found");
  if (opts.user.id !== order.buyerId && opts.user.id !== order.sellerId) {
    throw new HttpError(403, "Only the buyer or seller can open a dispute");
  }
  if (["completed", "cancelled", "refunded"].includes(order.status) && order.payment?.status === "released") {
    throw new HttpError(400, "This order can no longer be disputed");
  }
  if (order.payment && ["released", "refunded"].includes(order.payment.status)) {
    throw new HttpError(400, "This payment can no longer be frozen");
  }
  await freezeMarketplacePayment(order.id);
  await enableLegalHoldForListing(order.listingId, "Open dispute");
  await prisma.marketplaceDispute.upsert({
    where: { orderId: order.id },
    update: { reason: opts.reason, details: opts.details.trim(), status: "open" },
    create: {
      orderId: order.id,
      listingId: order.listingId,
      openedById: opts.user.id,
      reason: opts.reason,
      details: opts.details.trim(),
    },
  });
  return prisma.marketplaceOrder.update({
    where: { id: order.id },
    data: { status: "disputed" },
    include: orderInclude,
  });
}

export async function resolveMarketplaceDispute(opts: {
  disputeId: string;
  adminId: string;
  action: "release" | "partial_refund" | "full_refund";
  refundAmountCents?: number;
  resolutionNote?: string;
}) {
  const dispute = await prisma.marketplaceDispute.findUnique({
    where: { id: opts.disputeId },
    include: { order: { include: { payment: true } } },
  });
  if (!dispute) throw new HttpError(404, "Dispute not found");
  if (dispute.status !== "open") throw new HttpError(400, "This dispute is already resolved");
  const payment = dispute.order.payment;
  if (!payment) throw new HttpError(400, "No payment found for this order");

  if (opts.action === "release") {
    await prisma.marketplaceOrder.update({ where: { id: dispute.orderId }, data: { status: "awaiting_signoff" } });
    await completeProtectedOrder(dispute.orderId, { allowDisputed: true });
  } else if (opts.action === "full_refund") {
    await refundMarketplacePayment(dispute.orderId);
    await prisma.marketplaceOrder.update({
      where: { id: dispute.orderId },
      data: { status: "refunded", cancelledBy: "admin" },
    });
    await prisma.marketplaceListing.update({
      where: { id: dispute.listingId },
      data: { status: "active" },
    });
  } else {
    const refundAmountCents = opts.refundAmountCents;
    if (!refundAmountCents || refundAmountCents >= payment.amountCents) {
      throw new HttpError(400, "Partial refund must be less than the held amount");
    }
    await refundMarketplacePayment(dispute.orderId, refundAmountCents);
    await prisma.marketplaceOrder.update({ where: { id: dispute.orderId }, data: { status: "awaiting_signoff" } });
    await releaseMarketplacePayment(dispute.orderId, {
      allowDisputed: true,
      amountCents: payment.amountCents - refundAmountCents,
    });
    await prisma.marketplaceListing.update({ where: { id: dispute.listingId }, data: { status: "sold" } });
    await prisma.marketplaceOrder.update({
      where: { id: dispute.orderId },
      data: { status: "completed", handoffPin: "" },
    });
  }

  await prisma.marketplaceDispute.update({
    where: { id: dispute.id },
    data: {
      status: "resolved",
      resolution: opts.action,
      resolutionNote: opts.resolutionNote?.trim() || "",
      refundAmountCents:
        opts.action === "partial_refund" ? opts.refundAmountCents : opts.action === "full_refund" ? payment.amountCents : 0,
      resolvedAt: new Date(),
      resolvedById: opts.adminId,
    },
  });
  await releaseListingLegalHoldIfClear(dispute.listingId);
  return prisma.marketplaceDispute.findUniqueOrThrow({
    where: { id: dispute.id },
    include: { order: { include: { listing: true, buyer: true, seller: true, payment: true } }, openedBy: true },
  });
}

export async function cancelProtectedMarketplaceOrder(opts: { orderId: string; user: User }) {
  const order = await prisma.marketplaceOrder.findUnique({
    where: { id: opts.orderId },
    include: { payment: true },
  });
  if (!order) throw new HttpError(404, "Order not found");
  if (opts.user.id !== order.buyerId && opts.user.id !== order.sellerId) {
    throw new HttpError(403, "Only the buyer or seller can cancel this order");
  }
  if (!["funded"].includes(order.status)) {
    throw new HttpError(400, "Open a dispute after shipping or handoff has started");
  }
  await refundMarketplacePayment(order.id);
  await prisma.marketplaceListing.update({ where: { id: order.listingId }, data: { status: "active" } });
  return prisma.marketplaceOrder.update({
    where: { id: order.id },
    data: {
      status: "cancelled",
      cancelledBy: opts.user.id === order.buyerId ? "buyer" : "seller",
      handoffPin: "",
    },
    include: orderInclude,
  });
}

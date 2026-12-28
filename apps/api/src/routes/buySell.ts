import { Router } from "express";
import {
  MARKETPLACE_REPORT_REASONS,
  MARKETPLACE_SORTS,
  type MarketplaceSort,
} from "@bunny/shared";
import { prisma } from "../db.js";
import {
  assertCanDeletePhoto,
  assertCanPublish,
  assertListingEditable,
  assertListingOwner,
  ensureCoverPhoto,
  listingInclude,
  loadListing,
  parseListingInput,
  readMarketplacePhoto,
  removeMarketplacePhotoFile,
  saveMarketplaceDataUrl,
  saveMarketplacePhoto,
  serializeMarketplaceListing,
  enableLegalHoldForListing,
  listingHasLegalHold,
} from "../lib/buySell.js";
import { assertNoMarketplaceContent } from "../lib/contactFilter.js";
import { assertNoMarketplaceProhibitedItems } from "../lib/marketplacePolicy.js";
import { asyncHandler, HttpError, routeParam } from "../lib/http.js";
import { maybePhotoUpload, uploadedFiles } from "../lib/upload.js";
import { optionalAuth, requireAuth, requireMemberToCommunicate, type AuthedRequest } from "../middleware/auth.js";
import { listingRateLimit, meetupRateLimit, messageRateLimit, paymentRateLimit, pinRateLimit, reportRateLimit } from "../lib/rateLimit.js";
import { applyDistance, parseViewerGeo, pointFromRecord } from "../lib/geo.js";
import {
  assertMarketplaceNotBlocked,
  cancelMarketplaceMeetup,
  completeMarketplaceHandoff,
  loadActiveMeetupForListing,
  reserveMarketplaceMeetup,
  serializeMarketplaceReview,
  serializeMeetup,
  verifiedHandoffCounts,
} from "../lib/marketplaceSafety.js";
import { writeSecurityAudit } from "../lib/security.js";
import {
  cancelProtectedMarketplaceOrder,
  completeProtectedOrder,
  createProtectedMarketplaceOrder,
  loadActiveProtectedOrder,
  markProtectedOrderDelivered,
  maybeAutoReleaseMarketplaceOrder,
  openMarketplaceDispute,
  serializeMarketplaceOrder,
  shipProtectedMarketplaceOrder,
  verifyProtectedHandoff,
} from "../lib/marketplaceOrders.js";

export const buySellRouter = Router();

function viewerId(req: { user?: { id: string } }) {
  return req.user?.id || null;
}

function asRecord(body: unknown) {
  return body && typeof body === "object" ? (body as Record<string, unknown>) : {};
}

function readMarketplaceOfferAmountCents(body: unknown) {
  const record = asRecord(body);
  const raw = record.amountCents ?? (record.amount == null || record.amount === "" ? undefined : Number(record.amount) * 100);
  if (raw === undefined || raw === null || raw === "") {
    throw new HttpError(400, "Offer amount must be greater than zero");
  }
  const amountCents = typeof raw === "number" ? raw : Number(raw);
  if (!Number.isFinite(amountCents)) {
    throw new HttpError(400, "Offer amount must be a number greater than zero");
  }
  const rounded = Math.round(amountCents);
  if (rounded <= 0) throw new HttpError(400, "Offer amount must be greater than zero");
  return rounded;
}

buySellRouter.get(
  "/photos/:id",
  optionalAuth,
  asyncHandler(async (req, res) => {
    const photo = await prisma.marketplaceListingPhoto.findUnique({
      where: { id: routeParam(req.params.id) },
      include: { listing: true },
    });
    if (!photo) throw new HttpError(404, "Photo not found");
    const user = (req as AuthedRequest).user;
    if (
      (photo.listing.status === "draft" || photo.listing.status === "removed") &&
      photo.listing.sellerId !== user?.id &&
      !user?.isAdmin
    ) {
      throw new HttpError(404, "Photo not found");
    }
    const buffer = await readMarketplacePhoto(photo.filePath);
    res.setHeader("Content-Type", photo.mimeType);
    res.setHeader("Cache-Control", photo.listing.status === "draft" ? "private, max-age=60" : "public, max-age=3600");
    res.send(buffer);
  }),
);

buySellRouter.get(
  "/listings",
  optionalAuth,
  asyncHandler(async (req, res) => {
    const q = String(req.query.q || "").trim();
    const category = String(req.query.category || "").trim();
    const condition = String(req.query.condition || "").trim();
    const country = String(req.query.country || "").trim().toUpperCase();
    const state = String(req.query.state || "").trim();
    const county = String(req.query.county || "").trim();
    const city = String(req.query.city || "").trim();
    const minPrice = req.query.minPrice !== undefined && req.query.minPrice !== "" ? Number(req.query.minPrice) : null;
    const maxPrice = req.query.maxPrice !== undefined && req.query.maxPrice !== "" ? Number(req.query.maxPrice) : null;
    const sort = (MARKETPLACE_SORTS as readonly string[]).includes(String(req.query.sort || ""))
      ? (String(req.query.sort) as MarketplaceSort)
      : "newest";

    const listings = await prisma.marketplaceListing.findMany({
      where: {
        status: "active",
        ...(category ? { category } : {}),
        ...(condition ? { condition } : {}),
        ...(country ? { country } : {}),
        ...(state ? { state: { contains: state } } : {}),
        ...(county ? { county: { contains: county } } : {}),
        ...(city ? { city: { contains: city } } : {}),
        ...(minPrice !== null && Number.isFinite(minPrice) ? { priceCents: { gte: Math.round(minPrice * 100) } } : {}),
        ...(maxPrice !== null && Number.isFinite(maxPrice)
          ? { priceCents: { ...(minPrice !== null && Number.isFinite(minPrice) ? { gte: Math.round(minPrice * 100) } : {}), lte: Math.round(maxPrice * 100) } }
          : {}),
        ...(q
          ? {
              OR: [
                { title: { contains: q } },
                { description: { contains: q } },
                { city: { contains: q } },
                { county: { contains: q } },
              ],
            }
          : {}),
      },
      include: {
        ...listingInclude,
        saves: { select: { userId: true } },
      },
      orderBy:
        sort === "price_asc"
          ? [{ priceCents: "asc" }, { createdAt: "desc" }]
          : sort === "price_desc"
            ? [{ priceCents: "desc" }, { createdAt: "desc" }]
            : [{ createdAt: "desc" }],
      take: req.query.lat || req.query.lng ? 200 : 80,
    });

    const counties = [
      ...new Set(
        (
          await prisma.marketplaceListing.findMany({
            where: { status: "active", county: { not: "" } },
            select: { county: true },
            take: 200,
          })
        ).map((item) => item.county),
      ),
    ].sort();

    const serialized = listings.map((listing) => serializeMarketplaceListing(listing, viewerId(req as AuthedRequest)));
    const counts = await verifiedHandoffCounts(listings.map((listing) => listing.sellerId));
    const withTrust = serialized.map((listing) => ({
      ...listing,
      seller: { ...listing.seller, verifiedHandoffCount: counts.get(listing.seller.id) || 0 },
    }));
    const viewerGeo = parseViewerGeo(req.query as Record<string, unknown>);
    res.json({
      listings: applyDistance(
        withTrust.map((listing, index) => ({ listing, record: listings[index]! })),
        viewerGeo,
        (item) => pointFromRecord(item.record) || pointFromRecord(item.record.seller),
      ).map((item) => ({ ...item.listing, distanceMiles: item.distanceMiles })),
      counties,
    });
  }),
);

buySellRouter.get(
  "/mine",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    const listings = await prisma.marketplaceListing.findMany({
      where: { sellerId: user.id },
      include: { ...listingInclude, saves: { select: { userId: true } } },
      orderBy: { updatedAt: "desc" },
    });
    res.json({ listings: listings.map((listing) => serializeMarketplaceListing(listing, user.id)) });
  }),
);

buySellRouter.get(
  "/saved",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    const saves = await prisma.marketplaceSave.findMany({
      where: { userId: user.id },
      include: {
        listing: { include: { ...listingInclude, saves: { select: { userId: true } } } },
      },
      orderBy: { createdAt: "desc" },
    });
    res.json({
      listings: saves
        .filter((save) => save.listing.status !== "draft" && save.listing.status !== "removed")
        .map((save) => serializeMarketplaceListing(save.listing, user.id)),
    });
  }),
);

buySellRouter.post(
  "/listings",
  listingRateLimit,
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    const input = parseListingInput(asRecord(req.body));
    const listing = await prisma.marketplaceListing.create({
      data: {
        sellerId: user.id,
        ...input,
        latitude: input.latitude,
        longitude: input.longitude,
        status: "draft",
      },
      include: { ...listingInclude, saves: { select: { userId: true } } },
    });
    res.status(201).json({ listing: serializeMarketplaceListing(listing, user.id) });
  }),
);

buySellRouter.get(
  "/listings/:id",
  optionalAuth,
  asyncHandler(async (req, res) => {
    const listing = await loadListing(routeParam(req.params.id));
    if (!listing) throw new HttpError(404, "Listing not found");
    const user = (req as AuthedRequest).user;
    if (
      (listing.status === "draft" || listing.status === "removed") &&
      listing.sellerId !== user?.id &&
      !user?.isAdmin
    ) {
      throw new HttpError(404, "Listing not found");
    }
    const serialized = serializeMarketplaceListing(listing, user?.id);
    const counts = await verifiedHandoffCounts([listing.sellerId]);
    serialized.seller.verifiedHandoffCount = counts.get(listing.sellerId) || 0;
    const meetup = user ? await loadActiveMeetupForListing(listing.id) : null;
    const isParty = Boolean(user && meetup && (meetup.buyerId === user.id || meetup.sellerId === user.id || user.isAdmin));
    let order = user ? await loadActiveProtectedOrder(listing.id) : null;
    if (order) order = (await maybeAutoReleaseMarketplaceOrder(order.id)) || order;
    const isOrderParty = Boolean(user && order && (order.buyerId === user.id || order.sellerId === user.id || user.isAdmin));
    const reviews =
      meetup?.status === "completed" || order?.status === "completed"
        ? await prisma.marketplaceReview.findMany({
            where: { listingId: listing.id },
            include: { reviewer: true, reviewee: true },
            orderBy: { createdAt: "desc" },
          })
        : [];
    res.json({
      listing: {
        ...serialized,
        meetup: isParty && meetup ? serializeMeetup(meetup, user?.id) : meetup && user?.isAdmin ? serializeMeetup(meetup, user.id) : null,
        order: isOrderParty && order ? serializeMarketplaceOrder(order, user?.id) : null,
        reviews: reviews.map(serializeMarketplaceReview),
      },
    });
  }),
);

buySellRouter.patch(
  "/listings/:id",
  listingRateLimit,
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    const existing = await loadListing(routeParam(req.params.id));
    if (!existing) throw new HttpError(404, "Listing not found");
    assertListingOwner(existing, user.id);
    assertListingEditable(existing);
    const body = asRecord(req.body);
    const input = parseListingInput(
      {
        title: body.title ?? existing.title,
        description: body.description ?? existing.description,
        sellerNote: body.sellerNote ?? existing.sellerNote,
        category: body.category ?? existing.category,
        condition: body.condition ?? existing.condition,
        fulfillment: body.fulfillment ?? existing.fulfillment,
        country: body.country ?? existing.country,
        state: body.state ?? existing.state,
        county: body.county ?? existing.county,
        city: body.city ?? existing.city,
        negotiable: body.negotiable ?? existing.negotiable,
        priceCents: body.priceCents ?? existing.priceCents,
        latitude: body.latitude ?? existing.latitude,
        longitude: body.longitude ?? existing.longitude,
      },
    );
    const status = typeof body.status === "string" ? body.status : existing.status;
    if (status !== existing.status) {
      if (!["active", "pending", "sold", "draft"].includes(status)) {
        throw new HttpError(400, "Status must be active, pending, or sold");
      }
      if (status === "active") await assertCanPublish(existing.id);
      if (status === "sold") {
        throw new HttpError(400, "Mark an item sold by verifying the in-person handoff PIN");
      }
      if (status === "active") {
        const reserved = await prisma.marketplaceMeetup.findFirst({
          where: { listingId: existing.id, status: "reserved" },
        });
        if (reserved) throw new HttpError(400, "Cancel the reserved meetup before making this listing active again");
      }
    }
    const listing = await prisma.marketplaceListing.update({
      where: { id: existing.id },
      data: { ...input, status },
      include: { ...listingInclude, saves: { select: { userId: true } } },
    });
    res.json({ listing: serializeMarketplaceListing(listing, user.id) });
  }),
);

buySellRouter.post(
  "/listings/:id/publish",
  listingRateLimit,
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    const existing = await loadListing(routeParam(req.params.id));
    if (!existing) throw new HttpError(404, "Listing not found");
    assertListingOwner(existing, user.id);
    assertListingEditable(existing);
    parseListingInput(existing);
    await assertCanPublish(existing.id);
    const listing = await prisma.marketplaceListing.update({
      where: { id: existing.id },
      data: { status: "active" },
      include: { ...listingInclude, saves: { select: { userId: true } } },
    });
    res.json({ listing: serializeMarketplaceListing(listing, user.id) });
  }),
);

buySellRouter.delete(
  "/listings/:id",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    const existing = await prisma.marketplaceListing.findUnique({
      where: { id: routeParam(req.params.id) },
      include: { photos: true },
    });
    if (!existing) throw new HttpError(404, "Listing not found");
    assertListingOwner(existing, user.id);
    assertListingEditable(existing);
    if (await listingHasLegalHold(existing.id)) {
      throw new HttpError(403, "This listing is on legal hold while a scam report is under review", "PHOTO_LEGAL_HOLD");
    }
    for (const photo of existing.photos) {
      await removeMarketplacePhotoFile(photo.filePath);
    }
    await prisma.marketplaceListing.delete({ where: { id: existing.id } });
    res.json({ ok: true });
  }),
);

buySellRouter.post(
  "/listings/:id/photos",
  requireAuth,
  maybePhotoUpload,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    const existing = await loadListing(routeParam(req.params.id));
    if (!existing) throw new HttpError(404, "Listing not found");
    assertListingOwner(existing, user.id);
    assertListingEditable(existing);
    const files = uploadedFiles(req);
    const dataUrls = Array.isArray(req.body?.photos)
      ? (req.body.photos as unknown[]).filter((item): item is string => typeof item === "string")
      : typeof req.body?.photo === "string"
        ? [req.body.photo]
        : [];
    if (!files.length && !dataUrls.length) throw new HttpError(400, "Upload at least one photo");
    for (const file of files) {
      await saveMarketplacePhoto({
        listingId: existing.id,
        uploadedById: user.id,
        mimeType: file.mimetype,
        buffer: file.buffer,
      });
    }
    for (const dataUrl of dataUrls) {
      await saveMarketplaceDataUrl({ listingId: existing.id, uploadedById: user.id, dataUrl });
    }
    const listing = await loadListing(existing.id);
    res.status(201).json({ listing: serializeMarketplaceListing(listing!, user.id) });
  }),
);

buySellRouter.patch(
  "/listings/:id/photos/reorder",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    const existing = await loadListing(routeParam(req.params.id));
    if (!existing) throw new HttpError(404, "Listing not found");
    assertListingOwner(existing, user.id);
    assertListingEditable(existing);
    const photoIds = Array.isArray(req.body?.photoIds) ? req.body.photoIds.map(String) : [];
    if (photoIds.length !== existing.photos.length) throw new HttpError(400, "Send every photo id in the new order");
    const known = new Set(existing.photos.map((photo) => photo.id));
    if (photoIds.some((id: string) => !known.has(id))) throw new HttpError(400, "Photo order includes an unknown photo");
    await Promise.all(
      photoIds.map((id: string, index: number) =>
        prisma.marketplaceListingPhoto.update({ where: { id }, data: { sortOrder: index } }),
      ),
    );
    const listing = await loadListing(existing.id);
    res.json({ listing: serializeMarketplaceListing(listing!, user.id) });
  }),
);

buySellRouter.post(
  "/listings/:id/photos/:photoId/cover",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    const existing = await loadListing(routeParam(req.params.id));
    if (!existing) throw new HttpError(404, "Listing not found");
    assertListingOwner(existing, user.id);
    assertListingEditable(existing);
    const photoId = routeParam(req.params.photoId);
    if (!existing.photos.some((photo) => photo.id === photoId)) throw new HttpError(404, "Photo not found");
    await prisma.marketplaceListingPhoto.updateMany({
      where: { listingId: existing.id },
      data: { isCover: false },
    });
    await prisma.marketplaceListingPhoto.update({
      where: { id: photoId },
      data: { isCover: true },
    });
    const listing = await loadListing(existing.id);
    res.json({ listing: serializeMarketplaceListing(listing!, user.id) });
  }),
);

buySellRouter.delete(
  "/listings/:id/photos/:photoId",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    const existing = await loadListing(routeParam(req.params.id));
    if (!existing) throw new HttpError(404, "Listing not found");
    assertListingOwner(existing, user.id);
    assertListingEditable(existing);
    const photo = existing.photos.find((item) => item.id === routeParam(req.params.photoId));
    if (!photo) throw new HttpError(404, "Photo not found");
    await assertCanDeletePhoto(existing, photo);
    await prisma.marketplaceListingPhoto.delete({ where: { id: photo.id } });
    await removeMarketplacePhotoFile(photo.filePath);
    await ensureCoverPhoto(existing.id);
    const listing = await loadListing(existing.id);
    res.json({ listing: serializeMarketplaceListing(listing!, user.id) });
  }),
);

buySellRouter.post(
  "/listings/:id/save",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    const listing = await loadListing(routeParam(req.params.id));
    if (!listing || listing.status === "draft" || listing.status === "removed") throw new HttpError(404, "Listing not found");
    await prisma.marketplaceSave.upsert({
      where: { userId_listingId: { userId: user.id, listingId: listing.id } },
      update: {},
      create: { userId: user.id, listingId: listing.id },
    });
    const updated = await loadListing(listing.id);
    res.json({ listing: serializeMarketplaceListing(updated!, user.id) });
  }),
);

buySellRouter.delete(
  "/listings/:id/save",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    await prisma.marketplaceSave.deleteMany({
      where: { userId: user.id, listingId: routeParam(req.params.id) },
    });
    const listing = await loadListing(routeParam(req.params.id));
    if (!listing) throw new HttpError(404, "Listing not found");
    res.json({ listing: serializeMarketplaceListing(listing, user.id) });
  }),
);

buySellRouter.post(
  "/listings/:id/offers",
  requireAuth,
  requireMemberToCommunicate,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    const listing = await loadListing(routeParam(req.params.id));
    if (!listing || listing.status !== "active") throw new HttpError(404, "Listing not found");
    if (listing.sellerId === user.id) throw new HttpError(400, "You cannot make an offer on your own listing");
    await assertMarketplaceNotBlocked(user.id, listing.sellerId);
    const amountCents = readMarketplaceOfferAmountCents(req.body);
    const message = typeof req.body?.message === "string" ? req.body.message.trim() : "";
    assertNoMarketplaceContent(message);
    assertNoMarketplaceProhibitedItems(message);
    const offer = await prisma.marketplaceOffer.upsert({
      where: { listingId_buyerId: { listingId: listing.id, buyerId: user.id } },
      update: { amountCents, message, status: "pending" },
      create: { listingId: listing.id, buyerId: user.id, amountCents, message, status: "pending" },
      include: { buyer: true },
    });
    res.status(201).json({
      offer: {
        id: offer.id,
        listingId: offer.listingId,
        amountCents: offer.amountCents,
        message: offer.message,
        status: offer.status,
        createdAt: offer.createdAt.toISOString(),
        buyer: { id: offer.buyer.id, name: offer.buyer.name },
      },
    });
  }),
);

buySellRouter.get(
  "/listings/:id/offers",
  requireAuth,
  requireMemberToCommunicate,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    const listing = await loadListing(routeParam(req.params.id));
    if (!listing) throw new HttpError(404, "Listing not found");
    const offers = await prisma.marketplaceOffer.findMany({
      where: {
        listingId: listing.id,
        ...(listing.sellerId === user.id ? {} : { buyerId: user.id }),
      },
      include: { buyer: true },
      orderBy: { createdAt: "desc" },
    });
    res.json({
      offers: offers.map((offer) => ({
        id: offer.id,
        listingId: offer.listingId,
        amountCents: offer.amountCents,
        message: offer.message,
        status: offer.status,
        createdAt: offer.createdAt.toISOString(),
        buyer: { id: offer.buyer.id, name: offer.buyer.name },
      })),
    });
  }),
);

buySellRouter.post(
  "/offers/:id/accept",
  requireAuth,
  requireMemberToCommunicate,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    const offer = await prisma.marketplaceOffer.findUnique({
      where: { id: routeParam(req.params.id) },
      include: { listing: true, buyer: true },
    });
    if (!offer) throw new HttpError(404, "Offer not found");
    if (offer.listing.sellerId !== user.id) throw new HttpError(403, "Only the seller can accept this offer");
    await prisma.marketplaceOffer.update({ where: { id: offer.id }, data: { status: "accepted" } });
    await prisma.marketplaceOffer.updateMany({
      where: { listingId: offer.listingId, id: { not: offer.id }, status: "pending" },
      data: { status: "declined" },
    });
    await prisma.marketplaceListing.update({
      where: { id: offer.listingId },
      data: { status: "pending" },
    });
    const buyer = await prisma.user.findUnique({ where: { id: offer.buyerId } });
    if (!buyer) throw new HttpError(404, "Buyer not found");
    const meetup = await reserveMarketplaceMeetup({
      listingId: offer.listingId,
      buyer,
      amountCents: offer.amountCents,
      offerId: offer.id,
    });
    res.json({ ok: true, status: "accepted", meetup: serializeMeetup(meetup, user.id) });
  }),
);

buySellRouter.post(
  "/offers/:id/decline",
  requireAuth,
  requireMemberToCommunicate,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    const offer = await prisma.marketplaceOffer.findUnique({
      where: { id: routeParam(req.params.id) },
      include: { listing: true },
    });
    if (!offer) throw new HttpError(404, "Offer not found");
    if (offer.listing.sellerId !== user.id) throw new HttpError(403, "Only the seller can decline this offer");
    await prisma.marketplaceOffer.update({ where: { id: offer.id }, data: { status: "declined" } });
    res.json({ ok: true, status: "declined" });
  }),
);

buySellRouter.get(
  "/listings/:id/messages",
  requireAuth,
  requireMemberToCommunicate,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    const listing = await loadListing(routeParam(req.params.id));
    if (!listing) throw new HttpError(404, "Listing not found");
    const messages = await prisma.marketplaceMessage.findMany({
      where: {
        listingId: listing.id,
        OR: [{ senderId: user.id }, { recipientId: user.id }, { listing: { sellerId: user.id } }],
      },
      include: { sender: true, recipient: true },
      orderBy: { createdAt: "asc" },
    });
    res.json({
      messages: messages.map((message) => ({
        id: message.id,
        listingId: message.listingId,
        body: message.body,
        createdAt: message.createdAt.toISOString(),
        sender: { id: message.sender.id, name: message.sender.name },
        recipient: { id: message.recipient.id, name: message.recipient.name },
      })),
    });
  }),
);

buySellRouter.post(
  "/listings/:id/messages",
  requireAuth,
  requireMemberToCommunicate,
  messageRateLimit,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    const listing = await loadListing(routeParam(req.params.id));
    if (!listing || listing.status === "draft") throw new HttpError(404, "Listing not found");
    const body = typeof req.body?.body === "string" ? req.body.body.trim() : "";
    if (!body) throw new HttpError(400, "Write a message");
    assertNoMarketplaceContent(body);
    assertNoMarketplaceProhibitedItems(body);
    let recipientId = listing.sellerId;
    if (user.id === listing.sellerId) {
      recipientId = typeof req.body?.recipientId === "string" ? req.body.recipientId : "";
      if (!recipientId) throw new HttpError(400, "Choose who to reply to");
    }
    if (recipientId === user.id) throw new HttpError(400, "You cannot message yourself");
    await assertMarketplaceNotBlocked(user.id, recipientId);
    const message = await prisma.marketplaceMessage.create({
      data: {
        listingId: listing.id,
        senderId: user.id,
        recipientId,
        body,
      },
      include: { sender: true, recipient: true },
    });
    res.status(201).json({
      message: {
        id: message.id,
        listingId: message.listingId,
        body: message.body,
        createdAt: message.createdAt.toISOString(),
        sender: { id: message.sender.id, name: message.sender.name },
        recipient: { id: message.recipient.id, name: message.recipient.name },
      },
    });
  }),
);

buySellRouter.post(
  "/listings/:id/report",
  requireAuth,
  reportRateLimit,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    const listing = await loadListing(routeParam(req.params.id));
    if (!listing || listing.status === "draft" || listing.status === "removed") throw new HttpError(404, "Listing not found");
    if (listing.sellerId === user.id) throw new HttpError(400, "You cannot report your own listing");
    const reason = typeof req.body?.reason === "string" ? req.body.reason : "other";
    if (!(MARKETPLACE_REPORT_REASONS as readonly string[]).includes(reason)) {
      throw new HttpError(400, "Choose a report reason");
    }
    const details = typeof req.body?.details === "string" ? req.body.details.trim() : "";
    const meetupId = typeof req.body?.meetupId === "string" ? req.body.meetupId : "";
    const report = await prisma.marketplaceReport.create({
      data: {
        listingId: listing.id,
        reporterId: user.id,
        meetupId: meetupId || null,
        reason,
        details,
      },
    });
    await enableLegalHoldForListing(listing.id, "Open scam report");
    await writeSecurityAudit({
      actorId: user.id,
      action: "marketplace_scam_report",
      targetType: "marketplace_listing",
      targetId: listing.id,
      details: `Reported ${listing.title} for ${reason}`,
    });
    res.status(201).json({ report: { id: report.id, status: report.status } });
  }),
);

buySellRouter.post(
  "/listings/:id/reserve",
  meetupRateLimit,
  requireAuth,
  requireMemberToCommunicate,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    const listing = await loadListing(routeParam(req.params.id));
    if (!listing || listing.status === "draft" || listing.status === "removed") throw new HttpError(404, "Listing not found");
    const meetup = await reserveMarketplaceMeetup({ listingId: listing.id, buyer: user });
    await writeSecurityAudit({
      actorId: user.id,
      action: "marketplace_meetup_reserved",
      targetType: "marketplace_meetup",
      targetId: meetup.id,
      details: `Reserved in-person meetup for ${listing.title}`,
    });
    res.status(201).json({ meetup: serializeMeetup(meetup, user.id) });
  }),
);

buySellRouter.get(
  "/meetups/:id",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    const meetup = await prisma.marketplaceMeetup.findUnique({
      where: { id: routeParam(req.params.id) },
      include: { buyer: true, seller: true },
    });
    if (!meetup) throw new HttpError(404, "Meetup not found");
    if (user.id !== meetup.buyerId && user.id !== meetup.sellerId && !user.isAdmin) {
      throw new HttpError(403, "Only the buyer and seller can view this meetup");
    }
    res.json({ meetup: serializeMeetup(meetup, user.id) });
  }),
);

buySellRouter.post(
  "/meetups/:id/handoff",
  pinRateLimit,
  requireAuth,
  requireMemberToCommunicate,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    const pin = typeof req.body?.pin === "string" ? req.body.pin.trim() : "";
    if (!/^\d{4}$/.test(pin)) throw new HttpError(400, "Enter the 4-digit handoff PIN");
    const meetup = await completeMarketplaceHandoff({
      meetupId: routeParam(req.params.id),
      seller: user,
      pin,
    });
    await writeSecurityAudit({
      actorId: user.id,
      action: "marketplace_handoff_verified",
      targetType: "marketplace_meetup",
      targetId: meetup.id,
      details: "Verified in-person handoff with buyer PIN",
    });
    res.json({ meetup: serializeMeetup(meetup, user.id) });
  }),
);

buySellRouter.post(
  "/meetups/:id/cancel",
  meetupRateLimit,
  requireAuth,
  asyncHandler(async (req, res) => {
    const meetup = await cancelMarketplaceMeetup({
      meetupId: routeParam(req.params.id),
      user: (req as AuthedRequest).user,
    });
    res.json({ meetup: serializeMeetup(meetup, (req as AuthedRequest).user.id) });
  }),
);

buySellRouter.post(
  "/meetups/:id/reviews",
  requireAuth,
  requireMemberToCommunicate,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    const meetup = await prisma.marketplaceMeetup.findUnique({ where: { id: routeParam(req.params.id) } });
    if (!meetup) throw new HttpError(404, "Meetup not found");
    if (meetup.status !== "completed") throw new HttpError(400, "Reviews open after a verified in-person handoff");
    if (user.id !== meetup.buyerId && user.id !== meetup.sellerId) {
      throw new HttpError(403, "Only the buyer and seller can leave a review");
    }
    const rating = Number(req.body?.rating);
    const comment = typeof req.body?.comment === "string" ? req.body.comment.trim() : "";
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw new HttpError(400, "Choose a rating from 1 to 5");
    assertNoMarketplaceContent(comment);
    const revieweeId = user.id === meetup.buyerId ? meetup.sellerId : meetup.buyerId;
    const review = await prisma.marketplaceReview.upsert({
      where: { meetupId_reviewerId: { meetupId: meetup.id, reviewerId: user.id } },
      update: { rating, comment },
      create: {
        meetupId: meetup.id,
        listingId: meetup.listingId,
        reviewerId: user.id,
        revieweeId,
        rating,
        comment,
      },
      include: { reviewer: true, reviewee: true },
    });
    res.status(201).json({ review: serializeMarketplaceReview(review) });
  }),
);

buySellRouter.post(
  "/users/:id/block",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    const blockedId = routeParam(req.params.id);
    if (blockedId === user.id) throw new HttpError(400, "You cannot block yourself");
    const target = await prisma.user.findUnique({ where: { id: blockedId } });
    if (!target) throw new HttpError(404, "Member not found");
    await prisma.marketplaceBlock.upsert({
      where: { blockerId_blockedId: { blockerId: user.id, blockedId } },
      update: {},
      create: { blockerId: user.id, blockedId },
    });
    res.json({ blocked: true });
  }),
);

buySellRouter.delete(
  "/users/:id/block",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    await prisma.marketplaceBlock.deleteMany({
      where: { blockerId: user.id, blockedId: routeParam(req.params.id) },
    });
    res.json({ blocked: false });
  }),
);

buySellRouter.post(
  "/listings/:id/buy-protected",
  paymentRateLimit,
  requireAuth,
  requireMemberToCommunicate,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    const listing = await loadListing(routeParam(req.params.id));
    if (!listing || listing.status === "draft" || listing.status === "removed") throw new HttpError(404, "Listing not found");
    const fulfillment = typeof req.body?.fulfillment === "string" ? req.body.fulfillment : listing.fulfillment;
    const order = await createProtectedMarketplaceOrder({
      listingId: listing.id,
      buyer: user,
      fulfillment,
    });
    await writeSecurityAudit({
      actorId: user.id,
      action: "marketplace_protected_purchase",
      targetType: "marketplace_order",
      targetId: order.id,
      details: `Held Protected Payment for ${listing.title}`,
    });
    res.status(201).json({ order: serializeMarketplaceOrder(order, user.id) });
  }),
);

buySellRouter.get(
  "/orders/:id",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    let order = await prisma.marketplaceOrder.findUnique({
      where: { id: routeParam(req.params.id) },
      include: { buyer: true, seller: true, payment: true, dispute: true, listing: true },
    });
    if (!order) throw new HttpError(404, "Order not found");
    if (user.id !== order.buyerId && user.id !== order.sellerId && !user.isAdmin) {
      throw new HttpError(403, "Only the buyer and seller can view this order");
    }
    order = (await maybeAutoReleaseMarketplaceOrder(order.id)) || order;
    res.json({ order: serializeMarketplaceOrder(order, user.id) });
  }),
);

buySellRouter.post(
  "/orders/:id/ship",
  requireAuth,
  requireMemberToCommunicate,
  asyncHandler(async (req, res) => {
    const trackingNumber = typeof req.body?.trackingNumber === "string" ? req.body.trackingNumber : "";
    const carrier = typeof req.body?.carrier === "string" ? req.body.carrier : "";
    const order = await shipProtectedMarketplaceOrder({
      orderId: routeParam(req.params.id),
      seller: (req as AuthedRequest).user,
      trackingNumber,
      carrier,
    });
    res.json({ order: serializeMarketplaceOrder(order, (req as AuthedRequest).user.id) });
  }),
);

buySellRouter.post(
  "/orders/:id/delivered",
  requireAuth,
  requireMemberToCommunicate,
  asyncHandler(async (req, res) => {
    const order = await markProtectedOrderDelivered({
      orderId: routeParam(req.params.id),
      user: (req as AuthedRequest).user,
    });
    res.json({ order: serializeMarketplaceOrder(order, (req as AuthedRequest).user.id) });
  }),
);

buySellRouter.post(
  "/orders/:id/handoff",
  pinRateLimit,
  requireAuth,
  requireMemberToCommunicate,
  asyncHandler(async (req, res) => {
    const pin = typeof req.body?.pin === "string" ? req.body.pin.trim() : "";
    if (!/^\d{4}$/.test(pin)) throw new HttpError(400, "Enter the 4-digit handoff PIN");
    const order = await verifyProtectedHandoff({
      orderId: routeParam(req.params.id),
      seller: (req as AuthedRequest).user,
      pin,
    });
    res.json({ order: serializeMarketplaceOrder(order, (req as AuthedRequest).user.id) });
  }),
);

buySellRouter.post(
  "/orders/:id/sign-off",
  requireAuth,
  requireMemberToCommunicate,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    const existing = await prisma.marketplaceOrder.findUnique({ where: { id: routeParam(req.params.id) } });
    if (!existing) throw new HttpError(404, "Order not found");
    if (existing.buyerId !== user.id) throw new HttpError(403, "Only the buyer can confirm receipt and release payout");
    if (existing.status !== "awaiting_signoff") throw new HttpError(400, "Sign-off opens after delivery or verified handoff");
    if (req.body?.confirmed !== true) throw new HttpError(400, "Confirm that you received the item");
    const order = await completeProtectedOrder(existing.id);
    res.json({ order: serializeMarketplaceOrder(order, user.id) });
  }),
);

buySellRouter.post(
  "/orders/:id/dispute",
  requireAuth,
  requireMemberToCommunicate,
  asyncHandler(async (req, res) => {
    const reason = typeof req.body?.reason === "string" ? req.body.reason : "other";
    const details = typeof req.body?.details === "string" ? req.body.details.trim() : "";
    if (details.length < 8) throw new HttpError(400, "Describe the issue");
    const order = await openMarketplaceDispute({
      orderId: routeParam(req.params.id),
      user: (req as AuthedRequest).user,
      reason,
      details,
    });
    res.json({ order: serializeMarketplaceOrder(order, (req as AuthedRequest).user.id) });
  }),
);

buySellRouter.post(
  "/orders/:id/cancel",
  requireAuth,
  asyncHandler(async (req, res) => {
    const order = await cancelProtectedMarketplaceOrder({
      orderId: routeParam(req.params.id),
      user: (req as AuthedRequest).user,
    });
    res.json({ order: serializeMarketplaceOrder(order, (req as AuthedRequest).user.id) });
  }),
);

buySellRouter.post(
  "/orders/:id/reviews",
  requireAuth,
  requireMemberToCommunicate,
  asyncHandler(async (req, res) => {
    const user = (req as AuthedRequest).user;
    const order = await prisma.marketplaceOrder.findUnique({ where: { id: routeParam(req.params.id) } });
    if (!order) throw new HttpError(404, "Order not found");
    if (order.status !== "completed") throw new HttpError(400, "Reviews open after the Protected Payment is released");
    if (user.id !== order.buyerId && user.id !== order.sellerId) {
      throw new HttpError(403, "Only the buyer and seller can leave a review");
    }
    const rating = Number(req.body?.rating);
    const comment = typeof req.body?.comment === "string" ? req.body.comment.trim() : "";
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw new HttpError(400, "Choose a rating from 1 to 5");
    const revieweeId = user.id === order.buyerId ? order.sellerId : order.buyerId;
    const review = await prisma.marketplaceReview.upsert({
      where: { orderId_reviewerId: { orderId: order.id, reviewerId: user.id } },
      update: { rating, comment },
      create: {
        orderId: order.id,
        listingId: order.listingId,
        reviewerId: user.id,
        revieweeId,
        rating,
        comment,
      },
      include: { reviewer: true, reviewee: true },
    });
    res.status(201).json({ review: serializeMarketplaceReview(review) });
  }),
);

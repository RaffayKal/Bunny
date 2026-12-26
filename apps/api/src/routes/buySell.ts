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
} from "../lib/buySell.js";
import { assertNoMarketplaceContent } from "../lib/contactFilter.js";
import { asyncHandler, HttpError, routeParam } from "../lib/http.js";
import { maybePhotoUpload, uploadedFiles } from "../lib/upload.js";
import { optionalAuth, requireAuth, requireMemberToCommunicate, type AuthedRequest } from "../middleware/auth.js";
import { messageRateLimit, reportRateLimit } from "../lib/rateLimit.js";
import { applyDistance, parseViewerGeo, pointFromRecord } from "../lib/geo.js";

export const buySellRouter = Router();

function viewerId(req: { user?: { id: string } }) {
  return req.user?.id || null;
}

function asRecord(body: unknown) {
  return body && typeof body === "object" ? (body as Record<string, unknown>) : {};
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
    const viewerGeo = parseViewerGeo(req.query as Record<string, unknown>);
    res.json({
      listings: applyDistance(
        serialized.map((listing, index) => ({ listing, record: listings[index]! })),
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
    res.json({ listing: serializeMarketplaceListing(listing, user?.id) });
  }),
);

buySellRouter.patch(
  "/listings/:id",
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
    await assertCanDeletePhoto(existing);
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
    const amountCents = Math.round(Number(req.body?.amountCents ?? Number(req.body?.amount) * 100));
    const message = typeof req.body?.message === "string" ? req.body.message.trim() : "";
    if (!Number.isFinite(amountCents) || amountCents < 0) throw new HttpError(400, "Enter an offer amount");
    assertNoMarketplaceContent(message);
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
    res.json({ ok: true, status: "accepted" });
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
    let recipientId = listing.sellerId;
    if (user.id === listing.sellerId) {
      recipientId = typeof req.body?.recipientId === "string" ? req.body.recipientId : "";
      if (!recipientId) throw new HttpError(400, "Choose who to reply to");
    }
    if (recipientId === user.id) throw new HttpError(400, "You cannot message yourself");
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
    assertNoMarketplaceContent(details);
    const report = await prisma.marketplaceReport.create({
      data: {
        listingId: listing.id,
        reporterId: user.id,
        reason,
        details,
      },
    });
    res.status(201).json({ report: { id: report.id, status: report.status } });
  }),
);

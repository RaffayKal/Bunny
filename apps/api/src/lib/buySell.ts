import {
  MARKETPLACE_LAST_PHOTOS_MESSAGE,
  MARKETPLACE_MAX_PHOTOS,
  MARKETPLACE_MIN_PHOTOS,
  MARKETPLACE_PHOTOS_REQUIRED_MESSAGE,
  isMarketplaceCategory,
  isMarketplaceCondition,
  isMarketplaceFulfillment,
  type MarketplaceListingDto,
  type MarketplacePhotoDto,
} from "@bunny/shared";
import type { MarketplaceListing, MarketplaceListingPhoto, User } from "@prisma/client";
import { prisma } from "../db.js";
import { assertNoMarketplaceContent } from "./contactFilter.js";
import { assertNoMarketplaceProhibitedItems } from "./marketplacePolicy.js";
import { HttpError } from "./http.js";
import { parseOptionalGeoInput, storedCoordinates } from "./geo.js";
import { storePhotoObject, readStoredPhoto, deleteStoredPhoto } from "./storage.js";
import { isMembershipActive } from "./users.js";

const DATA_URL = /^data:(image\/(?:png|jpeg|jpg|webp|gif));base64,([A-Za-z0-9+/=\s]+)$/i;

export const listingInclude = {
  seller: true,
  photos: { orderBy: [{ sortOrder: "asc" as const }, { createdAt: "asc" as const }] },
  _count: { select: { saves: true, offers: true } },
};

type ListingRecord = MarketplaceListing & {
  seller: User;
  photos: MarketplaceListingPhoto[];
  _count?: { saves: number; offers: number };
  saves?: Array<{ userId: string }>;
};

export function serializeMarketplacePhoto(photo: MarketplaceListingPhoto): MarketplacePhotoDto {
  return {
    id: photo.id,
    listingId: photo.listingId,
    url: `/api/marketplace/photos/${photo.id}`,
    mimeType: photo.mimeType,
    sortOrder: photo.sortOrder,
    isCover: photo.isCover,
    createdAt: photo.createdAt.toISOString(),
  };
}

export function serializeMarketplaceListing(
  listing: ListingRecord,
  viewerId?: string | null,
): MarketplaceListingDto {
  const photos = listing.photos.map(serializeMarketplacePhoto);
  const coverPhoto = photos.find((photo) => photo.isCover) || photos[0] || null;
  return {
    id: listing.id,
    title: listing.title,
    description: listing.description,
    priceCents: listing.priceCents,
    negotiable: listing.negotiable,
    category: listing.category,
    condition: listing.condition,
    fulfillment: listing.fulfillment,
    country: listing.country,
    state: listing.state,
    county: listing.county,
    city: listing.city,
    sellerNote: listing.sellerNote,
    status: listing.status,
    createdAt: listing.createdAt.toISOString(),
    updatedAt: listing.updatedAt.toISOString(),
    seller: {
      id: listing.seller.id,
      name: listing.seller.name,
      city: listing.seller.city,
      country: listing.seller.country,
      membershipActive: isMembershipActive(listing.seller),
      verifiedBadge: listing.seller.verifiedBadge,
      memberSince: listing.seller.createdAt.toISOString(),
      verifiedHandoffCount: 0,
    },
    photos,
    coverPhoto,
    saved: Boolean(viewerId && listing.saves?.some((save) => save.userId === viewerId)),
    saveCount: listing._count?.saves ?? listing.saves?.length ?? 0,
    offerCount: listing._count?.offers ?? 0,
  };
}

export function parseListingInput(body: Record<string, unknown>, { partial = false } = {}) {
  const title = typeof body.title === "string" ? body.title.trim() : "";
  const description = typeof body.description === "string" ? body.description.trim() : "";
  const sellerNote = typeof body.sellerNote === "string" ? body.sellerNote.trim() : "";
  const category = typeof body.category === "string" ? body.category.trim() : "";
  const condition = typeof body.condition === "string" ? body.condition.trim() : "";
  const fulfillment = typeof body.fulfillment === "string" ? body.fulfillment.trim() : "";
  const country = typeof body.country === "string" ? body.country.trim().toUpperCase() : "";
  const state = typeof body.state === "string" ? body.state.trim() : "";
  const county = typeof body.county === "string" ? body.county.trim() : "";
  const city = typeof body.city === "string" ? body.city.trim() : "";
  const latitude = body.latitude;
  const longitude = body.longitude;
  const negotiable = Boolean(body.negotiable);
  const priceRaw = body.priceCents ?? body.price;
  const priceCents =
    typeof priceRaw === "number"
      ? Math.round(priceRaw)
      : typeof priceRaw === "string" && priceRaw.trim()
        ? Math.round(Number(priceRaw) * (String(body.priceCents ?? "") === String(priceRaw) ? 1 : 100))
        : NaN;

  if (!partial || body.title !== undefined) {
    if (title.length < 3) throw new HttpError(400, "Add a title with at least 3 characters");
  }
  if (!partial || body.description !== undefined) {
    if (description.length < 8) throw new HttpError(400, "Add a description with at least 8 characters");
  }
  if (!partial || body.category !== undefined) {
    if (!isMarketplaceCategory(category)) throw new HttpError(400, "Choose a Marketplace category");
  }
  if (!partial || body.condition !== undefined) {
    if (!isMarketplaceCondition(condition)) throw new HttpError(400, "Choose the item condition");
  }
  if (!partial || body.fulfillment !== undefined) {
    if (!isMarketplaceFulfillment(fulfillment)) throw new HttpError(400, "Choose pickup, shipping, or both");
  }
  if (!partial || body.city !== undefined) {
    if (!city) throw new HttpError(400, "Add the city where the item is located");
  }
  if (!partial || body.priceCents !== undefined || body.price !== undefined) {
    if (!Number.isFinite(priceCents) || priceCents < 0) throw new HttpError(400, "Price must be $0 or more");
  }

  assertNoMarketplaceContent(title, description, sellerNote);
  assertNoMarketplaceProhibitedItems(title, description, sellerNote);

  return {
    title,
    description,
    sellerNote,
    category,
    condition,
    fulfillment,
    country: country || "US",
    state,
    county,
    city,
    negotiable,
    priceCents: Number.isFinite(priceCents) ? priceCents : 0,
    ...storedCoordinates({
      ...parseOptionalGeoInput(latitude, longitude),
      city,
      country: country || "US",
      state,
      county,
    }),
  };
}

export async function loadListing(id: string) {
  return prisma.marketplaceListing.findUnique({
    where: { id },
    include: {
      ...listingInclude,
      saves: { select: { userId: true } },
    },
  });
}

export function assertListingOwner(listing: { sellerId: string }, userId: string) {
  if (listing.sellerId !== userId) throw new HttpError(403, "Only the seller can change this listing");
}

export function assertListingEditable(listing: { status: string }) {
  if (listing.status === "removed") {
    throw new HttpError(403, "This listing was removed by Bunny", "LISTING_REMOVED");
  }
}

export async function assertCanPublish(listingId: string) {
  const count = await prisma.marketplaceListingPhoto.count({ where: { listingId } });
  if (count < MARKETPLACE_MIN_PHOTOS) {
    throw new HttpError(400, MARKETPLACE_PHOTOS_REQUIRED_MESSAGE, "PHOTOS_REQUIRED");
  }
}

export async function assertPhotoCapacity(listingId: string) {
  const count = await prisma.marketplaceListingPhoto.count({ where: { listingId } });
  if (count >= MARKETPLACE_MAX_PHOTOS) {
    throw new HttpError(400, "Marketplace listings can include up to 8 photos");
  }
}

export async function listingHasLegalHold(listingId: string) {
  const held = await prisma.marketplaceListingPhoto.count({
    where: { listingId, legalHold: true },
  });
  if (held > 0) return true;
  const openReports = await prisma.marketplaceReport.count({
    where: { listingId, status: "open" },
  });
  if (openReports > 0) return true;
  const openDisputes = await prisma.marketplaceDispute.count({
    where: { listingId, status: "open" },
  });
  return openDisputes > 0;
}

export async function enableLegalHoldForListing(listingId: string, reason = "Open scam report") {
  await prisma.marketplaceListingPhoto.updateMany({
    where: { listingId, legalHold: false },
    data: { legalHold: true, legalHoldReason: reason },
  });
}

export async function releaseListingLegalHoldIfClear(listingId: string) {
  const openReports = await prisma.marketplaceReport.count({
    where: { listingId, status: "open" },
  });
  if (openReports > 0) return;
  const openDisputes = await prisma.marketplaceDispute.count({
    where: { listingId, status: "open" },
  });
  if (openDisputes > 0) return;
  await prisma.marketplaceListingPhoto.updateMany({
    where: { listingId, legalHold: true },
    data: { legalHold: false, legalHoldReason: "" },
  });
}

export async function assertCanDeletePhoto(listing: { id: string; status: string }, photo?: { legalHold?: boolean }) {
  if (photo?.legalHold || (await listingHasLegalHold(listing.id))) {
    throw new HttpError(403, "These photos are on legal hold while a scam report is under review", "PHOTO_LEGAL_HOLD");
  }
  if (listing.status !== "active" && listing.status !== "pending") return;
  const count = await prisma.marketplaceListingPhoto.count({ where: { listingId: listing.id } });
  if (count <= MARKETPLACE_MIN_PHOTOS) {
    throw new HttpError(400, MARKETPLACE_LAST_PHOTOS_MESSAGE, "PHOTOS_REQUIRED");
  }
}

function decodeDataUrl(dataUrl: string) {
  const match = DATA_URL.exec(dataUrl.trim());
  if (!match) throw new HttpError(400, "Photos must be image data URLs");
  const mimeType = match[1].toLowerCase() === "image/jpg" ? "image/jpeg" : match[1].toLowerCase();
  const buffer = Buffer.from(match[2].replace(/\s/g, ""), "base64");
  return { mimeType, buffer };
}

export async function saveMarketplacePhoto(opts: {
  listingId: string;
  uploadedById: string;
  mimeType: string;
  buffer: Buffer;
}) {
  if (!opts.mimeType.startsWith("image/")) throw new HttpError(400, "Only image uploads are supported");
  if (opts.buffer.length < 24) throw new HttpError(400, "Photo file is empty");
  if (opts.buffer.length > 4_500_000) throw new HttpError(400, "Each photo must be under 4.5 MB");
  await assertPhotoCapacity(opts.listingId);
  const filePath = await storePhotoObject({
    jobId: `market-${opts.listingId}`,
    mimeType: opts.mimeType,
    buffer: opts.buffer,
  });
  const existing = await prisma.marketplaceListingPhoto.count({ where: { listingId: opts.listingId } });
  return prisma.marketplaceListingPhoto.create({
    data: {
      listingId: opts.listingId,
      uploadedById: opts.uploadedById,
      mimeType: opts.mimeType,
      filePath,
      sortOrder: existing,
      isCover: existing === 0,
    },
  });
}

export async function saveMarketplaceDataUrl(opts: { listingId: string; uploadedById: string; dataUrl: string }) {
  const decoded = decodeDataUrl(opts.dataUrl);
  return saveMarketplacePhoto({ ...opts, ...decoded });
}

export async function readMarketplacePhoto(filePath: string) {
  return readStoredPhoto(filePath);
}

export async function removeMarketplacePhotoFile(filePath: string) {
  return deleteStoredPhoto(filePath);
}

export async function ensureCoverPhoto(listingId: string) {
  const photos = await prisma.marketplaceListingPhoto.findMany({
    where: { listingId },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
  });
  if (!photos.length) return;
  if (photos.some((photo) => photo.isCover)) return;
  await prisma.marketplaceListingPhoto.update({
    where: { id: photos[0]!.id },
    data: { isCover: true },
  });
}

export const MARKETPLACE_MIN_PHOTOS = 3;
export const MARKETPLACE_MAX_PHOTOS = 8;

export const MARKETPLACE_CATEGORIES = [
  "Electronics",
  "Furniture",
  "Vehicles & Parts",
  "Clothing & Shoes",
  "Home & Garden",
  "Toys & Games",
  "Collectibles",
  "Sports & Outdoors",
  "Tools & Hardware",
  "Free Stuff",
  "Other",
] as const;
export type MarketplaceCategory = (typeof MARKETPLACE_CATEGORIES)[number];

export const MARKETPLACE_CONDITIONS = ["new", "like_new", "good", "fair", "for_parts"] as const;
export type MarketplaceCondition = (typeof MARKETPLACE_CONDITIONS)[number];

export const MARKETPLACE_CONDITION_LABELS: Record<MarketplaceCondition, string> = {
  new: "New",
  like_new: "Like new",
  good: "Good",
  fair: "Fair",
  for_parts: "For parts",
};

export const MARKETPLACE_FULFILLMENT = ["pickup", "shipping", "both"] as const;
export type MarketplaceFulfillment = (typeof MARKETPLACE_FULFILLMENT)[number];

export const MARKETPLACE_FULFILLMENT_LABELS: Record<MarketplaceFulfillment, string> = {
  pickup: "Pickup",
  shipping: "Shipping",
  both: "Pickup or shipping",
};

export const MARKETPLACE_STATUSES = ["draft", "active", "pending", "sold", "removed"] as const;
export type MarketplaceStatus = (typeof MARKETPLACE_STATUSES)[number];

export const MARKETPLACE_REPORT_STATUSES = ["open", "resolved", "dismissed"] as const;
export type MarketplaceReportStatus = (typeof MARKETPLACE_REPORT_STATUSES)[number];

export const MARKETPLACE_SORTS = ["newest", "price_asc", "price_desc"] as const;
export type MarketplaceSort = (typeof MARKETPLACE_SORTS)[number];

export const MARKETPLACE_OFFER_STATUSES = ["pending", "accepted", "declined", "withdrawn"] as const;
export type MarketplaceOfferStatus = (typeof MARKETPLACE_OFFER_STATUSES)[number];

export const MARKETPLACE_REPORT_REASONS = [
  "asked_for_prepayment",
  "counterfeit_or_misrepresented",
  "no_show_or_bait_and_switch",
  "prohibited_item",
  "suspected_scam",
  "scam",
  "misleading",
  "offensive",
  "spam",
  "other",
] as const;

export const MARKETPLACE_REPORT_REASON_LABELS: Record<(typeof MARKETPLACE_REPORT_REASONS)[number], string> = {
  asked_for_prepayment: "Asked for prepayment / deposit",
  counterfeit_or_misrepresented: "Counterfeit or misrepresented item",
  no_show_or_bait_and_switch: "No-show / bait-and-switch",
  prohibited_item: "Prohibited item",
  suspected_scam: "Suspected scam",
  scam: "Scam",
  misleading: "Misleading listing",
  offensive: "Offensive",
  spam: "Spam",
  other: "Other",
};

export const MARKETPLACE_MEETUP_STATUSES = ["reserved", "completed", "cancelled"] as const;
export type MarketplaceMeetupStatus = (typeof MARKETPLACE_MEETUP_STATUSES)[number];
export type MarketplaceReportReason = (typeof MARKETPLACE_REPORT_REASONS)[number];

export const MARKETPLACE_PHOTOS_REQUIRED_MESSAGE =
  "Marketplace listings need at least 3 photos of the item (up to 8).";

export const MARKETPLACE_LAST_PHOTOS_MESSAGE =
  "Active listings must keep at least 3 photos. Add another photo before deleting this one.";

export function isMarketplaceCategory(value: string): value is MarketplaceCategory {
  return (MARKETPLACE_CATEGORIES as readonly string[]).includes(value);
}

export function isMarketplaceCondition(value: string): value is MarketplaceCondition {
  return (MARKETPLACE_CONDITIONS as readonly string[]).includes(value);
}

export function isMarketplaceFulfillment(value: string): value is MarketplaceFulfillment {
  return (MARKETPLACE_FULFILLMENT as readonly string[]).includes(value);
}

export function marketplacePhotoCounter(uploaded: number) {
  return `At least 3 photos required · ${uploaded}/3 uploaded`;
}

export function marketplaceListedRecently(createdAt: string, now = Date.now()) {
  const created = new Date(createdAt).getTime();
  if (!Number.isFinite(created)) return "Listed recently";
  const minutes = Math.max(0, Math.round((now - created) / 60000));
  if (minutes < 60) return "Listed recently";
  const hours = Math.round(minutes / 60);
  if (hours < 24) return hours === 1 ? "Listed 1 hour ago" : `Listed ${hours} hours ago`;
  const days = Math.round(hours / 24);
  if (days === 1) return "Listed yesterday";
  if (days < 14) return `Listed ${days} days ago`;
  return "Listed recently";
}

export function formatMarketplacePrice(priceCents: number, currency = "USD") {
  if (priceCents <= 0) return "Free";
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency,
      minimumFractionDigits: priceCents % 100 === 0 ? 0 : 2,
      maximumFractionDigits: 2,
    }).format(priceCents / 100);
  } catch {
    return `$${(priceCents / 100).toFixed(2)}`;
  }
}

export type MarketplacePhotoDto = {
  id: string;
  listingId: string;
  url: string;
  mimeType: string;
  sortOrder: number;
  isCover: boolean;
  createdAt: string;
};

export type MarketplaceSellerDto = {
  id: string;
  name: string;
  city: string;
  country: string;
  membershipActive: boolean;
  verifiedBadge: boolean;
  memberSince: string;
  verifiedHandoffCount: number;
};

export type MarketplaceListingDto = {
  id: string;
  title: string;
  description: string;
  priceCents: number;
  negotiable: boolean;
  category: MarketplaceCategory | string;
  condition: MarketplaceCondition | string;
  fulfillment: MarketplaceFulfillment | string;
  country: string;
  state: string;
  county: string;
  city: string;
  sellerNote: string;
  status: MarketplaceStatus | string;
  createdAt: string;
  updatedAt: string;
  seller: MarketplaceSellerDto;
  photos: MarketplacePhotoDto[];
  coverPhoto: MarketplacePhotoDto | null;
  saved: boolean;
  saveCount: number;
  offerCount: number;
  distanceMiles?: number | null;
  meetup?: MarketplaceMeetupDto | null;
  order?: MarketplaceOrderDto | null;
  reviews?: MarketplaceReviewDto[];
};

export type MarketplaceOrderDto = {
  id: string;
  listingId: string;
  buyerId: string;
  sellerId: string;
  amountCents: number;
  currency: string;
  fulfillment: string;
  status: string;
  handoffPin: string | null;
  trackingNumber: string;
  carrier: string;
  shippedAt: string | null;
  deliveredAt: string | null;
  handedOffAt: string | null;
  signOffDeadline: string | null;
  createdAt: string;
  buyer: { id: string; name: string };
  seller: { id: string; name: string; payoutAccountStatus: string };
  payment: {
    id: string;
    status: string;
    amountCents: number;
    receiptNumber: string;
    bunnyFeeCents: number;
  } | null;
  dispute: {
    id: string;
    reason: string;
    details: string;
    status: string;
    resolution: string;
  } | null;
  bunnyFeeCents: number;
};

export type MarketplaceMeetupDto = {
  id: string;
  listingId: string;
  buyerId: string;
  sellerId: string;
  amountCents: number;
  status: MarketplaceMeetupStatus | string;
  handoffPin: string | null;
  handedOffAt: string | null;
  createdAt: string;
  buyer: { id: string; name: string };
  seller: { id: string; name: string };
};

export type MarketplaceReviewDto = {
  id: string;
  meetupId: string | null;
  listingId: string;
  rating: number;
  comment: string;
  createdAt: string;
  reviewer: { id: string; name: string };
  reviewee: { id: string; name: string };
};

export type MarketplaceOfferDto = {
  id: string;
  listingId: string;
  amountCents: number;
  message: string;
  status: MarketplaceOfferStatus | string;
  createdAt: string;
  buyer: { id: string; name: string };
};

export type MarketplaceMessageDto = {
  id: string;
  listingId: string;
  body: string;
  createdAt: string;
  sender: { id: string; name: string };
  recipient: { id: string; name: string };
};

export type AdminMarketplaceListingDto = {
  id: string;
  title: string;
  description: string;
  priceCents: number;
  category: string;
  condition: string;
  country: string;
  county: string;
  city: string;
  status: MarketplaceStatus | string;
  photoCount: number;
  reportCount: number;
  openReportCount: number;
  offerCount: number;
  createdAt: string;
  updatedAt: string;
  seller: { id: string; name: string; email: string; city: string; country: string; suspended: boolean };
  photos: MarketplacePhotoDto[];
  coverPhoto: MarketplacePhotoDto | null;
};

export type AdminMarketplaceReportDto = {
  id: string;
  reason: string;
  details: string;
  status: MarketplaceReportStatus | string;
  createdAt: string;
  legalHold: boolean;
  reporter: { id: string; name: string; email: string };
  listing: { id: string; title: string; status: string; city: string; county: string };
  seller: { id: string; name: string; email: string; suspended: boolean };
};

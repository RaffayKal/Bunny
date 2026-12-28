import { bankRailForCountry, countryByCode } from "./countries.js";

export {
  DISTANCE_RADIUS_MILES,
  haversineMiles,
  roundDistanceMiles,
  formatDistanceMiles,
  parseCoordinate,
  parseGeoPoint,
  parseRadiusMiles,
  distanceForPoint,
  sortByClosest,
  isValidLatitude,
  isValidLongitude,
  type DistanceRadiusMiles,
  type GeoPoint,
} from "./geo.js";

export {
  CATEGORY_GROUPS,
  JOB_CATEGORIES,
  JOB_CATEGORY_CATALOG,
  PAID_JOB_CATEGORY_CATALOG,
  DATING_CATEGORY_SLUG,
  DATING_CATEGORY_NAME,
  DATING_PAID_JOB_REJECTED_MESSAGE,
  isDatingJobCategory,
  isPaidJobCategory,
  paidJobCategories,
  categoryByName,
  categoryBySlug,
  searchCategories,
  CUSTOM_SERVICE_DEFAULT_GROUP,
  CUSTOM_CATEGORY_NAME,
  CUSTOM_SERVICE_GROUPS,
  isCustomServiceGroup,
  customServiceVisibleOnCategory,
  type CategoryGroup,
  type JobCategory,
  type JobCategorySlug,
  type CustomServiceGroup,
} from "./categories.js";

export {
  CONTACT_INFO_BLOCKED_MESSAGE,
  DATING_CONTACT_INFO_BLOCKED_MESSAGE,
  contactInfoError,
  datingContactInfoError,
  containsContactInfo,
  containsDatingSpam,
  findContactInfo,
  findPromoSpam,
} from "./contactFilter.js";

export {
  CUSTOM_JOB_POLICY_NOTE,
  PROHIBITED_SERVICES_NOTE,
  MARKETPLACE_POLICY_NOTE,
  MARKETPLACE_PROHIBITED_ITEM_MESSAGE,
  PROHIBITED_SERVICES_MESSAGE,
  findMarketplaceProhibitedItem,
  marketplaceProhibitedItemError,
  containsMarketplaceProhibitedItem,
  DATING_SFW_NOTE,
  findProhibitedServices,
  prohibitedServicesError,
  containsProhibitedServices,
} from "./marketplacePolicy.js";

export {
  DATING_MIN_AGE,
  DATING_MAX_AGE,
  DATING_AGE_RESTRICTED_CODE,
  DATING_AGE_RESTRICTED_MESSAGE,
  parseDateOfBirth,
  ageFromDateOfBirth,
  isAdultDateOfBirth,
  DATING_PHOTO_LIMIT,
  DATING_PHOTO_MAX_BYTES,
  DATING_PHOTO_MIME_TYPES,
  DATING_PHOTO_GUIDELINES,
  DATING_MEMBERSHIP_NOTE,
  DATING_CHAT_MEMBERSHIP_NOTE,
  DATING_INTRO_NOTE_MAX,
  DATING_INACTIVE_HIDE_DAYS,
  DATING_INTENT_TAGS,
  DATING_GENDERS,
  DATING_GENDER_LABELS,
  DATING_INTERESTED_IN_LABELS,
  DATING_GENDER_SETUP_CODE,
  DATING_GENDER_SETUP_MESSAGE,
  DATING_REPORT_STATUSES,
  isDatingIntentTag,
  isDatingGender,
  parseDatingGender,
  parseDatingInterestedIn,
  datingGenderSetupComplete,
  datingProfilesMutuallyCompatible,
  suggestDatingInterestedIn,
  datingActivityLabel,
  type DatingIntentTag,
  type DatingGender,
  type DatingPhotoDto,
  type DatingProfileDto,
  type DatingMessageDto,
  type DatingChatDto,
  type DatingReportStatus,
  type AdminDatingProfileDto,
  type AdminDatingReportDto,
} from "./dating.js";

export {
  MARKETPLACE_MIN_PHOTOS,
  MARKETPLACE_MAX_PHOTOS,
  MARKETPLACE_CATEGORIES,
  MARKETPLACE_CONDITIONS,
  MARKETPLACE_CONDITION_LABELS,
  MARKETPLACE_FULFILLMENT,
  MARKETPLACE_FULFILLMENT_LABELS,
  MARKETPLACE_STATUSES,
  MARKETPLACE_SORTS,
  MARKETPLACE_OFFER_STATUSES,
  MARKETPLACE_REPORT_REASONS,
  MARKETPLACE_REPORT_REASON_LABELS,
  MARKETPLACE_REPORT_STATUSES,
  MARKETPLACE_MEETUP_STATUSES,
  MARKETPLACE_PHOTOS_REQUIRED_MESSAGE,
  MARKETPLACE_LAST_PHOTOS_MESSAGE,
  isMarketplaceCategory,
  isMarketplaceCondition,
  isMarketplaceFulfillment,
  marketplacePhotoCounter,
  marketplaceListedRecently,
  formatMarketplacePrice,
  type MarketplaceCategory,
  type MarketplaceCondition,
  type MarketplaceFulfillment,
  type MarketplaceStatus,
  type MarketplaceSort,
  type MarketplaceOfferStatus,
  type MarketplaceReportReason,
  type MarketplaceReportStatus,
  type MarketplaceMeetupStatus,
  type MarketplacePhotoDto,
  type MarketplaceSellerDto,
  type MarketplaceListingDto,
  type MarketplaceOfferDto,
  type MarketplaceMessageDto,
  type MarketplaceMeetupDto,
  type MarketplaceOrderDto,
  type MarketplaceReviewDto,
  type AdminMarketplaceListingDto,
  type AdminMarketplaceReportDto,
} from "./buySell.js";

export {
  MARKETPLACE_CONTENT_BLOCKED_MESSAGE,
  MARKETPLACE_SCAM_BLOCKED_MESSAGE,
  MARKETPLACE_IN_PERSON_PAYMENT_NOTE,
  MARKETPLACE_SAFETY_CALLOUT,
  findAdvertisingSpam,
  findMarketplaceScam,
  findMarketplaceContentIssue,
  marketplaceContentError,
  containsMarketplaceContentIssue,
} from "./marketplaceContent.js";

export {
  COUNTRIES,
  CURRENCIES,
  bankRailForCountry,
  countryByCode,
  currencyForCountry,
  isSupportedCountry,
  searchCountries,
  type CountryCode,
  type CurrencyCode,
} from "./countries.js";

export const JOB_STATUSES = [
  "open",
  "pending_acceptance",
  "hired",
  "in_progress",
  "awaiting_signoff",
  "disputed",
  "completed",
  "cancelled",
  "declined",
  "no_show",
] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];

export const OFFER_STATUSES = ["pending", "accepted", "declined", "withdrawn"] as const;
export type OfferStatus = (typeof OFFER_STATUSES)[number];

export const MEMBERSHIP_STATUSES = [
  "none",
  "pending_verification",
  "active",
  "expired",
  "canceled",
] as const;
export type MembershipStatus = (typeof MEMBERSHIP_STATUSES)[number];

export const MEMBERSHIP_PAYMENT_STATUSES = [
  "open",
  "submitted",
  "approved",
  "rejected",
  "revoked",
] as const;
export type MembershipPaymentStatus = (typeof MEMBERSHIP_PAYMENT_STATUSES)[number];

export const JOB_PAYMENT_STATUSES = [
  "authorized",
  "held",
  "held_in_escrow",
  "disputed",
  "released",
  "refunded",
  "partially_refunded",
] as const;

export const DISPUTE_REASONS = [
  "incomplete_work",
  "damage",
  "no_show",
  "safety",
  "other",
] as const;
export type DisputeReason = (typeof DISPUTE_REASONS)[number];
export type JobPaymentStatus = (typeof JOB_PAYMENT_STATUSES)[number];

export const PAYMENT_METHOD_TYPES = ["card", "cashapp", "bank_account", "us_bank_account", "link"] as const;
export type PaymentMethodType = (typeof PAYMENT_METHOD_TYPES)[number];

export const BANK_ACCOUNT_TYPES = ["checking", "savings"] as const;
export type BankAccountType = (typeof BANK_ACCOUNT_TYPES)[number];

export const BANK_RAILS = ["ach", "sort_code", "sepa", "eft", "other"] as const;
export type BankRail = (typeof BANK_RAILS)[number];

export const ZERO_DECIMAL_CURRENCIES = ["BIF", "CLP", "DJF", "GNF", "ISK", "JPY", "KMF", "KRW", "MGA", "PYG", "RWF", "UGX", "VND", "VUV", "XAF", "XOF", "XPF"] as const;

export const COUNTRY_LOCALES: Record<string, string> = {
  US: "en-US",
  CA: "en-CA",
  GB: "en-GB",
  AU: "en-AU",
  MX: "es-MX",
  DE: "de-DE",
  FR: "fr-FR",
  ES: "es-ES",
  IT: "it-IT",
  NL: "nl-NL",
  IE: "en-IE",
  PT: "pt-PT",
  BE: "nl-BE",
  AT: "de-AT",
  SE: "sv-SE",
  NO: "nb-NO",
  DK: "da-DK",
  FI: "fi-FI",
  CH: "de-CH",
  NZ: "en-NZ",
  IN: "en-IN",
  SG: "en-SG",
  JP: "ja-JP",
  BR: "pt-BR",
  ZA: "en-ZA",
  AE: "en-AE",
};

export function localeForCountry(code?: string) {
  if (!code) return undefined;
  return COUNTRY_LOCALES[code.toUpperCase()];
}

export function isZeroDecimalCurrency(currency: string) {
  return (ZERO_DECIMAL_CURRENCIES as readonly string[]).includes(currency.toUpperCase());
}

export function stripeUnitAmount(amount: number, currency: string) {
  return isZeroDecimalCurrency(currency) ? Math.round(amount) : Math.round(amount * 100);
}

export function formatMoney(amount: number, currency = "USD", locale?: string) {
  try {
    const digits = isZeroDecimalCurrency(currency) ? 0 : Number.isInteger(amount) ? 0 : 2;
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency,
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(isZeroDecimalCurrency(currency) ? 0 : 2)}`;
  }
}

export function membershipMajorFromCents(cents = MEMBERSHIP_PRICE_CENTS) {
  return cents / 100;
}

export function formatMembershipPrice(cents = MEMBERSHIP_PRICE_CENTS) {
  return `${formatMoney(membershipMajorFromCents(cents), "USD", "en-US")}/month`;
}

export function formatMembershipPriceUsd(cents = MEMBERSHIP_PRICE_CENTS) {
  return formatMembershipPrice(cents).replace("/month", " USD/month");
}

export function formatMembershipPriceWithTax(cents = MEMBERSHIP_PRICE_CENTS) {
  return `${formatMembershipPriceUsd(cents)} + applicable taxes and any legally required fees`;
}

export function locationLabel(place: {
  neighborhood?: string | null;
  city?: string | null;
  county?: string | null;
  postalCode?: string | null;
  country?: string | null;
}) {
  const country = place.country ? countryByCode(place.country)?.name || place.country : "";
  return [place.neighborhood, place.city, place.county, place.postalCode, country].filter(Boolean).join(", ");
}

export const BANK_RAIL_LABELS: Record<BankRail, string> = {
  ach: "US ACH",
  sort_code: "UK sort code / account",
  sepa: "EU IBAN / SEPA",
  eft: "Canada EFT",
  other: "Local bank transfer",
};

export function bankRailLabel(rail?: string) {
  if (!rail) return BANK_RAIL_LABELS.other;
  return BANK_RAIL_LABELS[rail as BankRail] || rail;
}

export function stripeBankMethodForCountry(code: string) {
  const rail = bankRailForCountry(code);
  if (rail === "ach") return "us_bank_account";
  if (rail === "sort_code") return "bacs_debit";
  if (rail === "sepa") return "sepa_debit";
  if (rail === "eft") return "acss_debit";
  return "card";
}

export const BUDGET_TYPES = ["flat", "hourly"] as const;
export type BudgetType = (typeof BUDGET_TYPES)[number];

export const NO_MINIMUM_HOURS_NOTE = "No minimum hours — pay for the job getting done";

export const MEMBERSHIP_PRICE_CENTS = 99;
export const MEMBERSHIP_PRICE_MAJOR = membershipMajorFromCents(MEMBERSHIP_PRICE_CENTS);
export const MEMBERSHIP_DAYS = 30;

export type PublicUser = {
  id: string;
  name: string;
  country: string;
  city: string;
  postalCode: string;
  bio: string;
  skills: string[];
  membershipActive: boolean;
  averageRating: number | null;
  reviewCount: number;
  createdAt: string;
  offerServices: boolean;
  availability: string;
  serviceExperience: string;
  currency: string;
  availableToday: boolean;
  bringsOwnTools: boolean;
  hasTruckVan: boolean;
  reliabilityPercent: number;
  completedJobsCount: number;
  avgResponseMinutes: number | null;
  topBunny: boolean;
  noShowCount: number;
  helperCancelCount: number;
  verifiedBadge?: boolean;
  backgroundCheckedBadge?: boolean;
  distanceMiles?: number | null;
};

export type HelperServiceDto = {
  id: string;
  category: string;
  title: string;
  description: string;
  isCustom: boolean;
  categoryGroup: string;
  rateType: BudgetType;
  rateAmount: number;
  currency: string;
  experience: string;
};

export type CustomServiceListing = HelperServiceDto & {
  helper: HelperListing;
  distanceMiles?: number | null;
};

export type OfferedServiceListing = CustomServiceListing;

export type HelperListing = PublicUser & {
  services: HelperServiceDto[];
  matchedService: HelperServiceDto | null;
};

export type CategorySummary = {
  slug: string;
  name: string;
  icon: string;
  group: string;
  description: string;
  helperCount?: number;
  active?: boolean;
};

export type SessionUser = PublicUser & {
  email: string;
  isAdmin: boolean;
  membershipStatus: MembershipStatus;
  membershipExpiresAt: string | null;
  membershipSource: string | null;
  hasPaymentMethod: boolean;
  payoutAccountStatus: string;
  payoutCashtag: string;
  payoutBankNickname: string;
  payoutBankName: string;
  payoutAccountType: string;
  payoutLast4: string;
  payoutCountry: string;
  payoutRail: string;
  emailVerified: boolean;
  verifiedBadge: boolean;
  backgroundCheckedBadge: boolean;
  backgroundCheckStatus: string;
  notifyEmail: boolean;
  notifyInApp: boolean;
  services: HelperServiceDto[];
};

export function paymentStatusLabel(status: string) {
  if (status === "held_in_escrow" || status === "held" || status === "authorized") {
    return "Protected Payment · held until you approve";
  }
  if (status === "disputed") return "Protected Payment frozen";
  if (status === "released") return "Payment released";
  if (status === "refunded") return "Payment refunded";
  if (status === "partially_refunded") return "Partial refund issued";
  return status.replaceAll("_", " ");
}

export type JobSummary = {
  id: string;
  title: string;
  category: string;
  categoryGroup: string;
  isCustomRequest: boolean;
  description: string;
  country: string;
  city: string;
  county: string;
  neighborhood: string;
  postalCode: string;
  preferredDate: string;
  preferredTime: string;
  budgetType: BudgetType;
  budgetAmount: number;
  currency: string;
  agreedAmount: number | null;
  hours: number | null;
  address: string;
  status: JobStatus;
  createdAt: string;
  poster: PublicUser;
  hiredHelper: PublicUser | null;
  offerCount: number;
  checkInPin: string | null;
  checkedInAt: string | null;
  acceptedAt: string | null;
  completionNote: string;
  signOffDeadline: string | null;
  cancelledBy: string;
  noShow: boolean;
  bunnyFee: number;
  distanceMiles?: number | null;
};

export type OfferDto = {
  id: string;
  jobId: string;
  message: string;
  rateNote: string;
  proposedAmount: number | null;
  status: OfferStatus;
  createdAt: string;
  helper: PublicUser;
};

export type MessageDto = {
  id: string;
  jobId: string;
  body: string;
  createdAt: string;
  sender: { id: string; name: string };
};

export type ReviewDto = {
  id: string;
  jobId: string;
  rating: number;
  comment: string;
  createdAt: string;
  reviewer: { id: string; name: string };
  reviewee: { id: string; name: string };
};

export type MembershipInfo = {
  status: MembershipStatus;
  active: boolean;
  expiresAt: string | null;
  source: string | null;
  priceLabel: string;
  stripeEnabled: boolean;
  demoEnabled: boolean;
  storeBillingEnabled: boolean;
  storeBillingProvider: string;
  webCheckoutFallback: boolean;
  currency: string;
  priceAmount: number;
  receipts: Array<{
    id: string;
    referenceCode: string;
    source: string;
    amount: number;
    currency: string;
    methodLabel: string;
    receiptNumber: string | null;
    status: string;
    paidAt: string | null;
  }>;
};

export type SavedPaymentMethod = {
  id: string;
  type: PaymentMethodType;
  brand: string;
  last4: string;
  bankName: string;
  accountType: string;
  country: string;
  rail: string;
  isDemo: boolean;
  isDefault: boolean;
};

export type JobPaymentDto = {
  id: string;
  jobId: string;
  jobTitle: string;
  amount: number;
  currency: string;
  status: JobPaymentStatus;
  createdAt: string;
  releasedAt: string | null;
  refundedAt: string | null;
  hirerName: string;
  workerName: string;
  receiptNumber: string;
  refundedAmount: number;
};

export type JobPhotoDto = {
  id: string;
  jobId: string;
  kind: "completion" | "dispute";
  mimeType: string;
  url: string;
  createdAt: string;
  uploadedById: string;
};

export type DisputeDto = {
  id: string;
  jobId: string;
  reason: string;
  details: string;
  status: string;
  resolution: string;
  resolutionNote?: string;
  refundAmount: number | null;
  createdAt: string;
  resolvedAt: string | null;
  hirerName: string;
  helperName: string;
  jobTitle: string;
  photos: JobPhotoDto[];
  completionPhotos: JobPhotoDto[];
  completionNote: string;
  paymentStatus: string;
  paymentAmount: number;
  currency: string;
  messages?: MessageDto[];
};

export type AdminOverviewTotals = {
  totalUsers: number;
  activeMembers: number;
  membershipRevenue: number;
  bookings: { open: number; inProgress: number; awaitingSignoff: number; completed: number; disputed: number };
  escrowHeld: number;
  releasedToHelpers: number;
  refunded: number;
  openDisputes: number;
  dating: {
    totalProfiles: number;
    activeProfiles: number;
    openReports: number;
    mutualMatches: number;
  };
  marketplace: {
    activeListings: number;
    pendingListings: number;
    soldListings: number;
    pendingOrSoldListings: number;
    totalOffers: number;
    openReports: number;
  };
  vault?: {
    heldInVault: number;
    totalCollected: number;
    totalWithdrawnToBank: number;
    holdPayoutsInVault: boolean;
  };
};

export type EarningsSummary = {
  pendingTotal: number;
  paidTotal: number;
  pending: JobPaymentDto[];
  paid: JobPaymentDto[];
  payoutAccountStatus: string;
  payoutCashtag: string;
  payoutBankNickname: string;
  payoutBankName: string;
  payoutAccountType: string;
  payoutLast4: string;
  payoutCountry: string;
  payoutRail: string;
  stripeConnectEnabled: boolean;
  demoEnabled: boolean;
};

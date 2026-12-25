import { containsContactInfo, findContactInfo, findPromoSpam } from "./contactFilter.js";

export const MARKETPLACE_CONTENT_BLOCKED_MESSAGE =
  "Advertising, external links, and off-platform contact info are not allowed.";

const ADVERTISING_PATTERNS: Array<{ reason: string; pattern: RegExp }> = [
  { reason: "promo code", pattern: /\b(?:promo|discount|coupon|referral)\s*codes?\b/i },
  { reason: "use code", pattern: /\buse\s+(?:promo\s+|discount\s+|coupon\s+)?code\b/i },
  { reason: "referral", pattern: /\breferral\s+links?\b|\breferral\s+program\b/i },
  { reason: "website plug", pattern: /\bvisit\s+my\s+(?:website|site|store|shop|page|channel)\b/i },
  { reason: "store plug", pattern: /\bcheck\s+out\s+my\s+(?:store|shop|channel|website|site|page)\b/i },
  { reason: "link in bio", pattern: /\blink\s+in\s+(?:my\s+)?bio\b/i },
  { reason: "subscribe", pattern: /\bsubscribe\s+to\s+my\b/i },
  { reason: "follow page", pattern: /\bfollow\s+my\s+(?:page|channel|store|shop|account)\b/i },
  { reason: "affiliate", pattern: /\baffiliate\s+(?:link|code|marketing)\b|\bmy\s+affiliate\b/i },
  { reason: "marketing spam", pattern: /\b(?:sponsored\s+post|paid\s+promo|dm\s+for\s+promo)\b/i },
];

export function findAdvertisingSpam(text: string | null | undefined) {
  const value = (text || "").trim();
  if (!value) return { blocked: false, reasons: [] as string[] };
  const reasons = ADVERTISING_PATTERNS.filter((item) => item.pattern.test(value)).map((item) => item.reason);
  return { blocked: reasons.length > 0, reasons: [...new Set(reasons)] };
}

export function findMarketplaceContentIssue(text: string | null | undefined) {
  const contact = findContactInfo(text);
  const ads = findAdvertisingSpam(text);
  const promo = findPromoSpam(text);
  return {
    blocked: contact.blocked || ads.blocked || promo.blocked,
    reasons: [...new Set([...contact.reasons, ...ads.reasons, ...promo.reasons])],
  };
}

export function marketplaceContentError(...values: Array<string | null | undefined>) {
  return values.some((value) => findMarketplaceContentIssue(value).blocked) ? MARKETPLACE_CONTENT_BLOCKED_MESSAGE : "";
}

export function containsMarketplaceContentIssue(...values: Array<string | null | undefined>) {
  return Boolean(marketplaceContentError(...values)) || values.some((value) => containsContactInfo(value) || findAdvertisingSpam(value).blocked);
}

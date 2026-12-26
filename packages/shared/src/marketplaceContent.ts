import { containsContactInfo, findContactInfo, findPromoSpam } from "./contactFilter.js";

export const MARKETPLACE_CONTENT_BLOCKED_MESSAGE =
  "Advertising, external links, and off-platform contact info are not allowed.";

export const MARKETPLACE_SCAM_BLOCKED_MESSAGE =
  "Meet and pay in person after inspecting the item. Deposits, gift cards, wire transfers, crypto, and off-app prepayments are not allowed.";

export const MARKETPLACE_IN_PERSON_PAYMENT_NOTE =
  "Meet & pay in person after inspecting the item — never send deposits, gift cards, wire transfers, or off-app prepayments.";

export const MARKETPLACE_SAFETY_CALLOUT =
  "Pay in person only after inspecting the item. Never wire money or pay deposits upfront. Meet in a well-lit public place.";

const MARKETPLACE_SCAM_PATTERNS: Array<{ reason: string; pattern: RegExp }> = [
  { reason: "deposit", pattern: /\b(?:advance|upfront|security|holding)?\s*deposits?\b|\bdeposit\s+(?:first|now|required|to hold)\b|\bsend\s+(?:a\s+)?deposit\b/i },
  { reason: "prepayment", pattern: /\b(?:pre-?pay(?:ment)?|pay\s+(?:first|upfront|in advance|before (?:we )?meet)|advance\s+payment)\b/i },
  { reason: "shipping prepay", pattern: /\b(?:ship(?:ping)?\s+(?:fee|first|prepay)|pay\s+(?:for\s+)?shipping\s+(?:first|upfront)|courier\s+fee)\b/i },
  { reason: "gift card", pattern: /\bgift\s*cards?\b|\bgoogle\s+play\s+card|\bsteam\s+card|\bapple\s+gift\b/i },
  { reason: "crypto", pattern: /\b(?:bitcoin|btc|ethereum|eth|crypto(?:currency)?|usdt|usdc)\b/i },
  { reason: "wire", pattern: /\b(?:wire\s+transfer|bank\s+wire|western\s+union|moneygram|money\s+gram)\b/i },
  { reason: "off-app pay", pattern: /\b(?:cash\s*app|cashapp|venmo|zelle|paypal(?:\s+f(?:riends)?\s*(?:and|&)?\s*f(?:amily)?)?)\b/i },
  { reason: "payment link", pattern: /\b(?:pay\s+me\s+(?:on|via|through)|send\s+(?:money|payment)\s+(?:on|via|through)|payment\s+link)\b/i },
];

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

export function findMarketplaceScam(text: string | null | undefined) {
  const value = (text || "").trim();
  if (!value) return { blocked: false, reasons: [] as string[] };
  const reasons = MARKETPLACE_SCAM_PATTERNS.filter((item) => item.pattern.test(value)).map((item) => item.reason);
  return { blocked: reasons.length > 0, reasons: [...new Set(reasons)] };
}

export function findMarketplaceContentIssue(text: string | null | undefined) {
  const contact = findContactInfo(text);
  const ads = findAdvertisingSpam(text);
  const promo = findPromoSpam(text);
  const scam = findMarketplaceScam(text);
  return {
    blocked: contact.blocked || ads.blocked || promo.blocked || scam.blocked,
    reasons: [...new Set([...contact.reasons, ...ads.reasons, ...promo.reasons, ...scam.reasons])],
  };
}

export function marketplaceContentError(...values: Array<string | null | undefined>) {
  if (values.some((value) => findMarketplaceScam(value).blocked)) return MARKETPLACE_SCAM_BLOCKED_MESSAGE;
  return values.some((value) => {
    const contact = findContactInfo(value);
    const ads = findAdvertisingSpam(value);
    const promo = findPromoSpam(value);
    return contact.blocked || ads.blocked || promo.blocked;
  })
    ? MARKETPLACE_CONTENT_BLOCKED_MESSAGE
    : "";
}

export function containsMarketplaceContentIssue(...values: Array<string | null | undefined>) {
  return (
    Boolean(marketplaceContentError(...values)) ||
    values.some((value) => containsContactInfo(value) || findAdvertisingSpam(value).blocked || findMarketplaceScam(value).blocked)
  );
}

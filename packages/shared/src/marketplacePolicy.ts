export const CUSTOM_JOB_POLICY_NOTE =
  "Dating is a separate social tab for meeting people. It is not part of paid Jobs or Custom Requests.";

export const PROHIBITED_SERVICES_NOTE =
  "Adult, erotic, or sexual services and prostitution are prohibited in every Bunny category and custom job.";

export const DATING_SFW_NOTE =
  "Dating on Bunny is strictly non-sexual. Photos must be safe for work, with no nudity or explicit content.";

export const MARKETPLACE_POLICY_NOTE = `${CUSTOM_JOB_POLICY_NOTE} ${PROHIBITED_SERVICES_NOTE}`;

export const MARKETPLACE_PROHIBITED_ITEM_MESSAGE =
  "Counterfeit, stolen, illegal, or scam items are not allowed on Bunny Marketplace.";

const MARKETPLACE_PROHIBITED_ITEM_PATTERNS: Array<{ reason: string; pattern: RegExp }> = [
  { reason: "counterfeit", pattern: /\b(?:counterfeit|fake\s+(?:rolex|gucci|louis|nike|jordan|designer)|replica\s+(?:rolex|designer)|knock[- ]?off)\b/i },
  { reason: "stolen", pattern: /\b(?:stolen\s+(?:goods|item|phone|bike)|no\s+questions\s+asked)\b/i },
  { reason: "illegal", pattern: /\b(?:illegal\s+(?:item|goods|sale)|unregistered\s+(?:gun|firearm)|ghost\s+gun)\b/i },
  { reason: "scam listing", pattern: /\b(?:too\s+good\s+to\s+be\s+true|act\s+now\s+or\s+lose|guaranteed\s+profit)\b/i },
];

export function findMarketplaceProhibitedItem(text: string | null | undefined) {
  const value = (text || "").trim();
  if (!value) return { blocked: false, reasons: [] as string[] };
  const reasons = MARKETPLACE_PROHIBITED_ITEM_PATTERNS.filter((item) => item.pattern.test(value)).map((item) => item.reason);
  return { blocked: reasons.length > 0, reasons: [...new Set(reasons)] };
}

export function marketplaceProhibitedItemError(...values: Array<string | null | undefined>) {
  return values.some((value) => findMarketplaceProhibitedItem(value).blocked) ? MARKETPLACE_PROHIBITED_ITEM_MESSAGE : "";
}

export function containsMarketplaceProhibitedItem(...values: Array<string | null | undefined>) {
  return Boolean(marketplaceProhibitedItemError(...values));
}

export const PROHIBITED_SERVICES_MESSAGE =
  "Adult, erotic, or sexual services and prostitution are not allowed on Bunny. Keep listings, custom jobs, and bookings strictly non-sexual.";

const PROHIBITED_SERVICE_PATTERNS: Array<{ reason: string; pattern: RegExp }> = [
  { reason: "sexual", pattern: /\bsexual(?:ly)?\s+(?:service|services|favor|favors|favour|favours|massage|companion|companionship|meetup|meet-up)\b/i },
  { reason: "sexual", pattern: /\b(?:erotic|sensual|nuru|tantric)\s+(?:massage|services?|companion|companionship)\b/i },
  { reason: "erotic", pattern: /\berotic\b/i },
  { reason: "prostitution", pattern: /\bprostitut(?:e|es|ion|ing)\b/i },
  { reason: "escort", pattern: /\b(?:adult|erotic|sexual)\s+escort|\bescort\s+services?\b/i },
  { reason: "happy ending", pattern: /\bhappy\s*endings?\b/i },
  { reason: "full service", pattern: /\bfull[- ]service\s+(?:massage|companion|escort)\b/i },
  { reason: "adult services", pattern: /\badult\s+(?:services?|entertainment|massage)\b/i },
  { reason: "strip", pattern: /\bstrip(?:per|tease| club)\b/i },
  { reason: "porn", pattern: /\b(?:porn(?:ography|ographic)?|xxx)\b/i },
  { reason: "gfe", pattern: /\b(?:girlfriend|boyfriend)\s+experience\b|\bgfe\b/i },
  { reason: "brothel", pattern: /\bbrothel\b/i },
  { reason: "hookup sexual", pattern: /\b(?:sexual|erotic)\s+hook-?ups?\b/i },
  { reason: "extras", pattern: /\bmassage\s+with\s+(?:extras|benefits)\b/i },
];

export function findProhibitedServices(text: string | null | undefined) {
  const value = (text || "").trim();
  if (!value) return { blocked: false, reasons: [] as string[] };
  const reasons = PROHIBITED_SERVICE_PATTERNS.filter((item) => item.pattern.test(value)).map((item) => item.reason);
  return { blocked: reasons.length > 0, reasons: [...new Set(reasons)] };
}

export function prohibitedServicesError(...values: Array<string | null | undefined>) {
  return values.some((value) => findProhibitedServices(value).blocked) ? PROHIBITED_SERVICES_MESSAGE : "";
}

export function containsProhibitedServices(...values: Array<string | null | undefined>) {
  return Boolean(prohibitedServicesError(...values));
}

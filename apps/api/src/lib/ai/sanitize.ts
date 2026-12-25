import { containsContactInfo } from "@bunny/shared";
import type { AiDraft } from "./types.js";

const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const PHONE = /(?:\+?\d[\d\s().-]{5,}\d)/g;
const URL = /\bhttps?:\/\/\S+|\bwww\.[a-z0-9-]+\.[a-z]{2,}\S*/gi;
const OFF_PLATFORM =
  /\b(?:whats?app|wa\.me|telegram|t\.me|snapchat|instagram|venmo|zelle|paypal|paypal\.me|cash\s*app|call\s+me|text\s+me|dm\s+me)\b[:\s]*\S*/gi;
const CASH_TAG = /\$[A-Za-z][A-Za-z0-9_]{1,20}\b/g;

const SAFE_FALLBACK =
  "I can help with that on Bunny. Keep phone numbers, emails, and off-platform payment details out of posts, listings, and messages.";

export function sanitizeAiText(value: string) {
  let next = (value || "")
    .replace(EMAIL, "[contact removed]")
    .replace(URL, "[link removed]")
    .replace(OFF_PLATFORM, "[contact removed]")
    .replace(CASH_TAG, "[payment handle removed]")
    .replace(PHONE, (match) => (match.replace(/\D/g, "").length >= 7 ? "[phone removed]" : match));
  if (containsContactInfo(next)) return SAFE_FALLBACK;
  return next.trim() || SAFE_FALLBACK;
}

export function sanitizeAiDraft(draft: AiDraft): AiDraft {
  return {
    title: sanitizeAiText(draft.title).slice(0, 80),
    description: sanitizeAiText(draft.description).slice(0, 1200),
    categorySlug: draft.categorySlug,
    suggestedPriceUsd: draft.suggestedPriceUsd,
    tips: draft.tips.map((tip) => sanitizeAiText(tip)).filter(Boolean).slice(0, 5),
  };
}

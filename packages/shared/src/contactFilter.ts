export const CONTACT_INFO_BLOCKED_MESSAGE =
  "Phone numbers, emails, social handles, and outside contact links aren't allowed. Keep contact on Bunny so messaging stays inside the $0.99/month membership.";

export const DATING_CONTACT_INFO_BLOCKED_MESSAGE =
  "Dating bios, prompts, interests, names, and intro notes cannot include phone numbers, emails, social handles, or outside links. Keep contact on Bunny.";

const DIGIT_WORDS: Record<string, string> = {
  zero: "0",
  oh: "0",
  o: "0",
  one: "1",
  two: "2",
  three: "3",
  four: "4",
  five: "5",
  six: "6",
  seven: "7",
  eight: "8",
  nine: "9",
};

const SOCIAL_KEYWORDS = [
  "snapchat",
  "instagram",
  "tiktok",
  "whatsapp",
  "telegram",
  "discord",
  "twitter",
  "facebook",
  "onlyfans",
  "linktree",
];

const OFF_PLATFORM_PATTERNS: Array<{ reason: string; pattern: RegExp }> = [
  { reason: "whatsapp", pattern: /\bwhats?app\b|\bwa\.me\b/i },
  { reason: "telegram", pattern: /\btelegram\b|\bt\.me\b/i },
  { reason: "snapchat", pattern: /\bsnap(?:chat)?\b|\bs\s*n\s*a\s*p(?:\s*c\s*h\s*a\s*t)?\b|\bsc\s*:/i },
  { reason: "instagram", pattern: /\binstagram\b|\binsta(?:gram)?\b|\big\b|\bi\s+g\b|\big\s*:/i },
  { reason: "tiktok", pattern: /\btiktok\b|\btik\s*tok\b|\btt\b/i },
  { reason: "discord", pattern: /\bdiscord\b/i },
  { reason: "kik", pattern: /\bkik\b/i },
  { reason: "signal", pattern: /\bsignal\b/i },
  { reason: "twitter", pattern: /\btwitter\b|\bx\.com\b/i },
  { reason: "facebook", pattern: /\bfacebook\b|\bfb\.com\b/i },
  { reason: "onlyfans", pattern: /\bonly\s*fans\b/i },
  { reason: "linktree", pattern: /\blink\s*tree\b/i },
  { reason: "text me", pattern: /\btext\s+me\b/i },
  { reason: "call me", pattern: /\bcall\s+me\b/i },
  { reason: "dm me", pattern: /\bdm\s+me\b/i },
  { reason: "cash app", pattern: /\bcash\s*app\b|\$[A-Za-z][A-Za-z0-9_]{1,20}\b/i },
  { reason: "venmo", pattern: /\bvenmo\b|\bvenmo\.com\b/i },
  { reason: "zelle", pattern: /\bzelle\b/i },
  { reason: "paypal", pattern: /\bpaypal\b|\bpaypal\.me\b/i },
  { reason: "url", pattern: /\bhttps?:\/\/|\bwww\.[a-z0-9-]+\.[a-z]{2,}|\b[a-z0-9-]+\.(?:com|me|net|org|io|app|co|tv|gg)\b|\bt\.me\/[a-z0-9_]+/i },
  { reason: "handle", pattern: /(^|[\s(,])@[A-Za-z0-9._]{2,30}\b/ },
  { reason: "snapchat", pattern: /👻/ },
];

function stripSafeNumericContext(text: string) {
  return text
    .replace(/\$\s*\d+(?:\.\d{1,2})?/g, " ")
    .replace(/\b\d{4}-\d{2}-\d{2}\b/g, " ")
    .replace(/\b\d{1,2}\/\d{1,2}\/\d{2,4}\b/g, " ")
    .replace(/\b\d{1,2}:\d{2}(?:\s*[AaPp]\.?[Mm]\.?)?\b/g, " ")
    .replace(/\b\d{5}(?:-\d{4})?\b/g, " ");
}

function digitsOnly(value: string) {
  return value.replace(/\D/g, "");
}

function hasFormattedPhone(text: string) {
  const candidates = text.match(/(?:\+?\d[\d\s().-]{5,}\d)/g) || [];
  return candidates.some((candidate) => digitsOnly(candidate).length >= 7);
}

function hasSpacedDigits(text: string) {
  const candidates = text.match(/(?:\d[\s.-]+){6,}\d/g) || [];
  return candidates.some((candidate) => digitsOnly(candidate).length >= 7);
}

function tokenizeContactWords(text: string) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

function hasSpelledPhone(text: string) {
  const tokens = tokenizeContactWords(text);
  let run = 0;
  for (const token of tokens) {
    if (DIGIT_WORDS[token] || /^\d$/.test(token) || /^\d{2,}$/.test(token)) {
      run += /^\d{2,}$/.test(token) ? token.length : 1;
      if (run >= 7) return true;
    } else {
      run = 0;
    }
  }
  return false;
}

function hasEmail(text: string) {
  if (/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(text)) return true;
  return /\b[A-Z0-9._%+-]+\s*(?:@|\bat\b|\[at\]|\(at\))\s*[A-Z0-9.-]+\s*(?:\.|\bdot\b|\[dot\]|\(dot\))\s*[A-Z]{2,}\b/i.test(
    text,
  );
}

function compactSocialText(text: string) {
  return text.toLowerCase().replace(/[^a-z0-9👻]+/g, "");
}

function hasObfuscatedSocial(text: string) {
  const compact = compactSocialText(text);
  return SOCIAL_KEYWORDS.some((keyword) => compact.includes(keyword.replace(/\s+/g, "")));
}

export function findContactInfo(text: string | null | undefined) {
  const value = (text || "").trim();
  if (!value) return { blocked: false, reasons: [] as string[] };

  const reasons: string[] = [];
  const sanitized = stripSafeNumericContext(value);

  if (hasFormattedPhone(sanitized) || hasSpacedDigits(sanitized) || hasSpelledPhone(sanitized)) {
    reasons.push("phone");
  }
  if (hasEmail(value)) reasons.push("email");
  if (hasObfuscatedSocial(value)) reasons.push("social");
  for (const item of OFF_PLATFORM_PATTERNS) {
    if (item.pattern.test(value)) reasons.push(item.reason);
  }

  return { blocked: reasons.length > 0, reasons: [...new Set(reasons)] };
}

export function contactInfoError(...values: Array<string | null | undefined>) {
  return values.some((value) => findContactInfo(value).blocked) ? CONTACT_INFO_BLOCKED_MESSAGE : "";
}

export function datingContactInfoError(...values: Array<string | null | undefined>) {
  return values.some((value) => findContactInfo(value).blocked) ? DATING_CONTACT_INFO_BLOCKED_MESSAGE : "";
}

export function containsContactInfo(...values: Array<string | null | undefined>) {
  return Boolean(contactInfoError(...values));
}

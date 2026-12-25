export const CONTACT_INFO_BLOCKED_MESSAGE =
  "Phone numbers, emails, and outside contact links aren't allowed in posts or pre-hire offers for safety and Protected Payment coverage.";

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

const OFF_PLATFORM_PATTERNS: Array<{ reason: string; pattern: RegExp }> = [
  { reason: "whatsapp", pattern: /\bwhats?app\b|\bwa\.me\b/i },
  { reason: "telegram", pattern: /\btelegram\b|\bt\.me\b/i },
  { reason: "snapchat", pattern: /\bsnapchat\b|\bsnap\s*chat\b/i },
  { reason: "instagram", pattern: /\binstagram\b|\big\s*:/i },
  { reason: "text me", pattern: /\btext\s+me\b/i },
  { reason: "call me", pattern: /\bcall\s+me\b/i },
  { reason: "dm me", pattern: /\bdm\s+me\b/i },
  { reason: "cash app", pattern: /\bcash\s*app\b|\$[A-Za-z][A-Za-z0-9_]{1,20}\b/i },
  { reason: "venmo", pattern: /\bvenmo\b|\bvenmo\.com\b/i },
  { reason: "zelle", pattern: /\bzelle\b/i },
  { reason: "paypal", pattern: /\bpaypal\b|\bpaypal\.me\b/i },
  { reason: "url", pattern: /\bhttps?:\/\/|\bwww\.[a-z0-9-]+\.[a-z]{2,}/i },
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

export function findContactInfo(text: string | null | undefined) {
  const value = (text || "").trim();
  if (!value) return { blocked: false, reasons: [] as string[] };

  const reasons: string[] = [];
  const sanitized = stripSafeNumericContext(value);

  if (hasFormattedPhone(sanitized) || hasSpacedDigits(sanitized) || hasSpelledPhone(sanitized)) {
    reasons.push("phone");
  }
  if (hasEmail(value)) reasons.push("email");
  for (const item of OFF_PLATFORM_PATTERNS) {
    if (item.pattern.test(value)) reasons.push(item.reason);
  }

  return { blocked: reasons.length > 0, reasons: [...new Set(reasons)] };
}

export function contactInfoError(...values: Array<string | null | undefined>) {
  return values.some((value) => findContactInfo(value).blocked) ? CONTACT_INFO_BLOCKED_MESSAGE : "";
}

export function containsContactInfo(...values: Array<string | null | undefined>) {
  return Boolean(contactInfoError(...values));
}

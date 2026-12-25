const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function randomCode(prefix: string, length = 6) {
  let out = "";
  for (let i = 0; i < length; i += 1) {
    out += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
  }
  return `${prefix}-${out}`;
}

export function receiptNumber() {
  return randomCode("RCPT", 8);
}

export function demoBankToken() {
  return randomCode("BA", 10);
}

export function assertNoRawBankNumbers(body: Record<string, unknown> | undefined) {
  if (!body) return;
  const banned = [
    "routingNumber",
    "accountNumber",
    "routing",
    "account",
    "iban",
    "sortCode",
    "transitNumber",
    "institutionNumber",
  ];
  for (const key of banned) {
    if (key in body && body[key]) {
      throw new Error("RAW_BANK_NUMBERS");
    }
  }
}

export function assertNoRawCardNumbers(body: Record<string, unknown> | undefined) {
  if (!body) return;
  const banned = [
    "cardNumber",
    "fullCardNumber",
    "pan",
    "number",
    "cvc",
    "cvv",
    "expiry",
    "expMonth",
    "expYear",
    "expiration",
  ];
  for (const key of banned) {
    if (key in body && body[key]) {
      throw new Error("RAW_CARD_NUMBERS");
    }
  }
  const last4 = typeof body.last4 === "string" ? body.last4.replace(/\s+/g, "") : "";
  if (last4 && !/^\d{4}$/.test(last4)) {
    throw new Error("RAW_CARD_NUMBERS");
  }
}

export function normalizeCashtag(value: string) {
  const trimmed = value.trim();
  if (!trimmed) return "";
  return trimmed.startsWith("$") ? trimmed : `$${trimmed}`;
}

export function cashtagSlug(value: string) {
  return normalizeCashtag(value).replace(/^\$/, "");
}

export function parseJsonArray(value: string): string[] {
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

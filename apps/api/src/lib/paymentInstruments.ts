import { HttpError } from "./http.js";

export function digitsOnly(value: string) {
  return String(value || "").replace(/\D/g, "");
}

export function luhnValid(cardNumber: string) {
  const digits = digitsOnly(cardNumber);
  if (digits.length < 13 || digits.length > 19) return false;
  let sum = 0;
  let alternate = false;
  for (let i = digits.length - 1; i >= 0; i -= 1) {
    let n = Number(digits[i]);
    if (alternate) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    alternate = !alternate;
  }
  return sum % 10 === 0;
}

export function cardBrandFromNumber(cardNumber: string) {
  const digits = digitsOnly(cardNumber);
  if (/^4/.test(digits)) return "Visa";
  if (/^5[1-5]/.test(digits) || /^2(2[2-9]|[3-6]|7[01]|720)/.test(digits)) return "Mastercard";
  if (/^3[47]/.test(digits)) return "American Express";
  if (/^6(?:011|5)/.test(digits)) return "Discover";
  return "Card";
}

export function parseExpiry(value: string) {
  const match = String(value || "").trim().match(/^(\d{2})\s*\/\s*(\d{2}|\d{4})$/);
  if (!match) return null;
  const month = Number(match[1]);
  let year = Number(match[2]);
  if (year < 100) year += 2000;
  if (month < 1 || month > 12) return null;
  const expiry = new Date(year, month, 0, 23, 59, 59);
  if (expiry.getTime() < Date.now()) return null;
  return { month, year };
}

export function assertCardInput(input: {
  cardholderName: string;
  cardNumber: string;
  expiry: string;
  cvc: string;
}) {
  if (input.cardholderName.trim().length < 2) throw new HttpError(400, "Enter the cardholder name");
  if (!luhnValid(input.cardNumber)) throw new HttpError(400, "Enter a valid card number");
  if (!parseExpiry(input.expiry)) throw new HttpError(400, "Enter a valid expiration as MM/YY");
  const cvc = digitsOnly(input.cvc);
  if (cvc.length < 3 || cvc.length > 4) throw new HttpError(400, "Enter a valid CVC");
  return {
    cardholderName: input.cardholderName.trim(),
    cardNumber: digitsOnly(input.cardNumber),
    expiry: parseExpiry(input.expiry)!,
    cvc,
    last4: digitsOnly(input.cardNumber).slice(-4),
    brand: cardBrandFromNumber(input.cardNumber),
  };
}

export function assertBankInput(input: {
  accountHolderName: string;
  routingNumber: string;
  accountNumber: string;
  confirmAccountNumber: string;
  accountType: string;
}) {
  if (input.accountHolderName.trim().length < 2) throw new HttpError(400, "Enter the account holder name");
  const routing = digitsOnly(input.routingNumber);
  if (!/^\d{9}$/.test(routing)) throw new HttpError(400, "Enter a 9-digit routing number");
  const account = digitsOnly(input.accountNumber);
  const confirm = digitsOnly(input.confirmAccountNumber);
  if (account.length < 4 || account.length > 17) throw new HttpError(400, "Enter a valid account number");
  if (account !== confirm) throw new HttpError(400, "Account numbers do not match");
  if (input.accountType !== "checking" && input.accountType !== "savings") {
    throw new HttpError(400, "Choose checking or savings");
  }
  return {
    accountHolderName: input.accountHolderName.trim(),
    routingNumber: routing,
    accountNumber: account,
    accountType: input.accountType as "checking" | "savings",
    last4: account.slice(-4),
  };
}

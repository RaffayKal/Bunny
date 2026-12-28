export const MARKETPLACE_OFFER_AMOUNT_ERROR = "Offer amount must be greater than zero";

export function marketplaceOfferAmountCents(raw: string) {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const dollars = Number(trimmed);
  if (!Number.isFinite(dollars)) return null;
  const amountCents = Math.round(dollars * 100);
  if (amountCents <= 0) return null;
  return amountCents;
}

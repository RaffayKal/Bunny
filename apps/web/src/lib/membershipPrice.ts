import { useEffect, useState } from "react";
import { formatMembershipPrice, formatMembershipPriceUsd, MEMBERSHIP_PRICE_CENTS } from "@bunny/shared";
import { api } from "./api";

let cachedCents = MEMBERSHIP_PRICE_CENTS;
let pending: Promise<number> | null = null;

export const MEMBERSHIP_PRICE_WITH_TAX_SUFFIX = " + applicable taxes";

export function formatMembershipPriceWithTaxes(cents = MEMBERSHIP_PRICE_CENTS) {
  return `${formatMembershipPriceUsd(cents)}${MEMBERSHIP_PRICE_WITH_TAX_SUFFIX}`;
}

export async function loadMembershipPriceCents() {
  pending = api<{ membershipPriceCents?: number }>("/api/meta")
    .then((data) => {
      if (Number.isInteger(data.membershipPriceCents) && (data.membershipPriceCents || 0) > 0) {
        cachedCents = data.membershipPriceCents as number;
      }
      return cachedCents;
    })
    .catch(() => cachedCents);
  return pending;
}

export function useMembershipPrice() {
  const [cents, setCents] = useState(cachedCents);

  useEffect(() => {
    const refresh = () => void loadMembershipPriceCents().then(setCents);
    refresh();
    window.addEventListener("focus", refresh);
    window.addEventListener("bunny-meta", refresh);
    window.addEventListener("bunny-data", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.removeEventListener("focus", refresh);
      window.removeEventListener("bunny-meta", refresh);
      window.removeEventListener("bunny-data", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);

  const priceLabel = formatMembershipPrice(cents);
  const priceUsd = formatMembershipPriceUsd(cents);
  const priceUsdWithTax = formatMembershipPriceWithTaxes(cents);
  return {
    cents,
    priceLabel,
    priceUsd,
    priceUsdWithTax,
    priceMo: priceLabel.replace("/month", "/mo"),
    priceMoWithTax: priceUsdWithTax,
  };
}

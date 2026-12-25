import { useEffect, useState } from "react";
import { formatMembershipPrice, formatMembershipPriceUsd, formatMembershipPriceWithTax, MEMBERSHIP_PRICE_CENTS } from "@bunny/shared";
import { api } from "./api";

let cachedCents = MEMBERSHIP_PRICE_CENTS;
let pending: Promise<number> | null = null;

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
    return () => {
      window.removeEventListener("focus", refresh);
      window.removeEventListener("bunny-meta", refresh);
    };
  }, []);

  const priceLabel = formatMembershipPrice(cents);
  return {
    cents,
    priceLabel,
    priceUsd: formatMembershipPriceUsd(cents),
    priceUsdWithTax: formatMembershipPriceWithTax(cents),
    priceMo: priceLabel.replace("/month", "/mo"),
    priceMoWithTax: `${priceLabel.replace("/month", "/mo")} + taxes & legal fees`,
  };
}

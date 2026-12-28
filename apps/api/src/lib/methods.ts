import { prisma } from "../db.js";

export function serializePaymentMethod(method: {
  id: string;
  type: string;
  brand: string;
  last4: string;
  bankName: string;
  accountType: string;
  country: string;
  rail: string;
  isDemo: boolean;
  isDefault: boolean;
}) {
  return {
    id: method.id,
    type: method.type,
    brand: method.brand,
    last4: method.last4,
    bankName: method.bankName,
    accountType: method.accountType,
    country: method.country,
    rail: method.rail,
    isDemo: method.isDemo,
    isDefault: method.isDefault,
  };
}

export type StripePaymentMethodLike = {
  id: string;
  type: string;
  customer?: string | { id?: string } | null;
  card?: {
    brand?: string | null;
    last4?: string | null;
    wallet?: { type?: string | null } | null;
  } | null;
  link?: { email?: string | null } | null;
  us_bank_account?: { bank_name?: string | null; last4?: string | null; account_type?: string | null } | null;
  sepa_debit?: { last4?: string | null } | null;
  bacs_debit?: { last4?: string | null; sort_code?: string | null } | null;
  acss_debit?: { last4?: string | null } | null;
  billing_details?: { address?: { country?: string | null } | null; email?: string | null } | null;
};

function titleCaseBrand(brand?: string | null) {
  const value = (brand || "").trim();
  if (!value) return "";
  const known: Record<string, string> = {
    visa: "Visa",
    mastercard: "Mastercard",
    amex: "American Express",
    american_express: "American Express",
    discover: "Discover",
    diners: "Diners Club",
    jcb: "JCB",
    unionpay: "UnionPay",
  };
  return known[value.toLowerCase()] || value.charAt(0).toUpperCase() + value.slice(1);
}

function walletBrand(walletType: string | null | undefined, cardBrand?: string | null) {
  const label = walletType === "apple_pay" ? "Apple Pay" : walletType === "google_pay" ? "Google Pay" : "";
  if (!label) return "";
  const brand = titleCaseBrand(cardBrand);
  return brand ? `${label} · ${brand}` : label;
}

export function stripeMethodFields(pm: StripePaymentMethodLike) {
  const bank = pm.us_bank_account;
  const walletType = pm.card?.wallet?.type || "";
  const walletLabel = walletBrand(walletType, pm.card?.brand);
  const isLink = pm.type === "link";
  const isCard = pm.type === "card";
  return {
    type: pm.type === "cashapp" ? "cashapp" : isLink ? "link" : isCard ? "card" : "bank_account",
    brand:
      bank?.bank_name ||
      walletLabel ||
      (isLink ? "Stripe Link" : "") ||
      titleCaseBrand(pm.card?.brand) ||
      pm.card?.brand ||
      (pm.type === "cashapp" ? "Cash App Pay" : pm.type),
    last4:
      bank?.last4 ||
      pm.card?.last4 ||
      pm.sepa_debit?.last4 ||
      pm.bacs_debit?.last4 ||
      pm.acss_debit?.last4 ||
      (isLink || pm.type === "cashapp" ? (pm.type === "cashapp" ? "APP" : "") : "APP"),
    bankName: bank?.bank_name || pm.bacs_debit?.sort_code || (isLink ? pm.link?.email || pm.billing_details?.email || "" : ""),
    accountType: bank?.account_type || "",
    country: pm.billing_details?.address?.country || "",
    rail:
      pm.type === "us_bank_account"
        ? "ach"
        : pm.type === "bacs_debit"
          ? "sort_code"
          : pm.type === "sepa_debit"
            ? "sepa"
            : pm.type === "acss_debit"
              ? "eft"
              : "",
  };
}

export function stripeChargeMethodOptions(methodType: string) {
  if (methodType === "link") {
    return { payment_method_types: ["link"] as ["link"] };
  }
  return { automatic_payment_methods: { enabled: true as const, allow_redirects: "never" as const } };
}

export async function saveStripePaymentMethod(
  userId: string,
  pm: StripePaymentMethodLike,
  opts: { makeDefault?: boolean } = {},
) {
  const makeDefault = opts.makeDefault !== false;
  const existing = await prisma.savedPaymentMethod.findFirst({
    where: { userId, stripePaymentMethodId: pm.id },
  });
  if (makeDefault) {
    await prisma.savedPaymentMethod.updateMany({
      where: { userId },
      data: { isDefault: false },
    });
  }
  const fields = stripeMethodFields(pm);
  if (existing) {
    return prisma.savedPaymentMethod.update({
      where: { id: existing.id },
      data: {
        ...fields,
        isDemo: false,
        isDefault: makeDefault ? true : existing.isDefault,
        stripePaymentMethodId: pm.id,
      },
    });
  }
  return prisma.savedPaymentMethod.create({
    data: {
      userId,
      ...fields,
      isDemo: false,
      isDefault: makeDefault,
      stripePaymentMethodId: pm.id,
    },
  });
}

export async function ensureDefaultPaymentMethod(userId: string) {
  const currentDefault = await prisma.savedPaymentMethod.findFirst({
    where: { userId, isDefault: true },
  });
  if (currentDefault) return currentDefault;
  const latest = await prisma.savedPaymentMethod.findFirst({
    where: { userId },
    orderBy: { createdAt: "desc" },
  });
  if (!latest) return null;
  return prisma.savedPaymentMethod.update({
    where: { id: latest.id },
    data: { isDefault: true },
  });
}

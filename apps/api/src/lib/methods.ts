import type Stripe from "stripe";
import { prisma } from "../db.js";

export async function persistStripePaymentMethod(userId: string, pm: Stripe.PaymentMethod) {
  const existing = await prisma.savedPaymentMethod.findFirst({
    where: { userId, stripePaymentMethodId: pm.id },
  });
  await prisma.savedPaymentMethod.updateMany({
    where: { userId },
    data: { isDefault: false },
  });
  if (existing) {
    return prisma.savedPaymentMethod.update({
      where: { id: existing.id },
      data: { isDefault: true },
    });
  }
  const bank = pm.us_bank_account;
  return prisma.savedPaymentMethod.create({
    data: {
      userId,
      type: pm.type === "cashapp" ? "cashapp" : pm.type === "card" ? "card" : "bank_account",
      brand: bank?.bank_name || pm.card?.brand || (pm.type === "cashapp" ? "Cash App Pay" : pm.type),
      last4: bank?.last4 || pm.card?.last4 || pm.sepa_debit?.last4 || pm.bacs_debit?.last4 || pm.acss_debit?.last4 || "APP",
      bankName: bank?.bank_name || pm.bacs_debit?.sort_code || "",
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
      isDemo: false,
      isDefault: true,
      stripePaymentMethodId: pm.id,
    },
  });
}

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

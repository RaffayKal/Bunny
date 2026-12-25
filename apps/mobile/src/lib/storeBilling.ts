import { Platform } from "react-native";
import { api } from "./api";
import type { MembershipInfo, SessionUser } from "@bunny/shared";

export type StoreBillingProvider = "revenuecat" | "apple" | "google" | "fallback";

export type StoreBillingAdapter = {
  configured: boolean;
  provider: StoreBillingProvider;
  purchaseMembership: (userId: string) => Promise<{ user: SessionUser; membership: MembershipInfo } | { fallback: true; reason: string }>;
  restorePurchases: (userId: string) => Promise<{ user: SessionUser; membership: MembershipInfo } | { fallback: true; reason: string }>;
};

const REVENUECAT_KEY = process.env.EXPO_PUBLIC_REVENUECAT_API_KEY || "";

function fallback(reason: string) {
  return { fallback: true as const, reason };
}

async function loadPurchases() {
  try {
    const moduleName = "react-native-purchases";
    const loaded = await import(/* @vite-ignore */ moduleName);
    return loaded.default || loaded;
  } catch {
    return null;
  }
}

async function syncStoreMembership() {
  return api<{ user: SessionUser; membership: MembershipInfo }>("/api/membership/store-billing/sync", { method: "POST" });
}

export function getStoreBillingAdapter(): StoreBillingAdapter {
  const configured = Boolean(REVENUECAT_KEY);
  const provider: StoreBillingProvider = configured
    ? "revenuecat"
    : Platform.OS === "ios"
      ? "apple"
      : Platform.OS === "android"
        ? "google"
        : "fallback";

  return {
    configured,
    provider: configured ? "revenuecat" : "fallback",
    async purchaseMembership(userId: string) {
      if (!configured) {
        return fallback("Store billing is not configured. Use in-app checkout.");
      }
      const Purchases = await loadPurchases();
      if (!Purchases?.configure) {
        return fallback("Store billing is configured, but in-app purchases are unavailable in this build.");
      }
      await Purchases.configure({ apiKey: REVENUECAT_KEY, appUserID: userId });
      const offerings = await Purchases.getOfferings();
      const pkg = offerings?.current?.availablePackages?.[0];
      if (!pkg) return fallback("No App Store or Google Play membership package is available.");
      await Purchases.purchasePackage(pkg);
      return syncStoreMembership();
    },
    async restorePurchases(userId: string) {
      if (!configured) {
        return fallback("Store billing is not configured. Use in-app checkout.");
      }
      const Purchases = await loadPurchases();
      if (!Purchases?.configure) {
        return fallback("Store billing is configured, but in-app purchases are unavailable in this build.");
      }
      await Purchases.configure({ apiKey: REVENUECAT_KEY, appUserID: userId });
      await Purchases.restorePurchases();
      return syncStoreMembership();
    },
  };
}

export function storeBillingLabel() {
  if (REVENUECAT_KEY) return "App Store / Google Play via RevenueCat";
  if (Platform.OS === "ios") return "Apple In-App Purchase";
  if (Platform.OS === "android") return "Google Play Billing";
  return "Store billing";
}

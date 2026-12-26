import { prisma } from "../db.js";
import { isProduction, revenueCatApiKey, storeBillingWebhookSecret } from "../env.js";
import { HttpError } from "./http.js";
import { timingSafeEqualString } from "./security.js";
import { activatePaidMembership, membershipExpiry } from "./membership.js";

const ACTIVE_EVENTS = new Set([
  "INITIAL_PURCHASE",
  "RENEWAL",
  "UNCANCELLATION",
  "PRODUCT_CHANGE",
  "NON_RENEWING_PURCHASE",
  "TEST",
]);
const INACTIVE_EVENTS = new Set(["CANCELLATION", "EXPIRATION", "BILLING_ISSUE"]);

export type StoreBillingEvent = {
  userId: string;
  active: boolean;
  expiresAt?: Date | null;
  store?: string;
  productId?: string;
  eventType?: string;
  transactionId?: string;
};

function asDate(value: unknown) {
  if (typeof value === "number" && Number.isFinite(value)) return new Date(value);
  if (typeof value === "string" && value.trim()) {
    const numeric = Number(value);
    if (Number.isFinite(numeric) && value.trim().length >= 10) return new Date(numeric);
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  return null;
}

export function parseWebhookBody(body: unknown) {
  if (Buffer.isBuffer(body)) {
    const text = body.toString("utf8").trim();
    return text ? JSON.parse(text) : {};
  }
  if (typeof body === "string") {
    const text = body.trim();
    return text ? JSON.parse(text) : {};
  }
  return body && typeof body === "object" ? body : {};
}

export function assertStoreBillingWebhookAuth(headerValue: string | undefined) {
  const secret = storeBillingWebhookSecret();
  if (!secret) {
    if (isProduction()) throw new HttpError(401, "Store billing webhook secret is not configured");
    return;
  }
  const token = (headerValue || "").replace(/^Bearer\s+/i, "").trim();
  if (!timingSafeEqualString(token, secret)) throw new HttpError(401, "Invalid store billing webhook secret");
}

export function parseStoreBillingEvent(payload: Record<string, unknown>): StoreBillingEvent {
  const event = (payload.event && typeof payload.event === "object" ? payload.event : payload) as Record<string, unknown>;
  const userId = String(event.app_user_id || event.userId || event.appUserId || "").trim();
  if (!userId) throw new HttpError(400, "Store billing event is missing a user id");
  const eventType = String(event.type || event.eventType || "").toUpperCase();
  const expiresAt = asDate(event.expiration_at_ms || event.expiresAt || event.expirationAt);
  const explicitActive = typeof event.active === "boolean" ? event.active : null;
  const active =
    explicitActive ??
    (INACTIVE_EVENTS.has(eventType) ? false : ACTIVE_EVENTS.has(eventType) || !eventType);
  return {
    userId,
    active,
    expiresAt,
    store: String(event.store || event.provider || "revenuecat"),
    productId: event.product_id ? String(event.product_id) : event.productId ? String(event.productId) : undefined,
    eventType: eventType || undefined,
    transactionId: event.transaction_id
      ? String(event.transaction_id)
      : event.original_transaction_id
        ? String(event.original_transaction_id)
        : undefined,
  };
}

export async function applyStoreBillingEvent(event: StoreBillingEvent) {
  const user =
    (await prisma.user.findUnique({ where: { id: event.userId } })) ||
    (await prisma.user.findFirst({ where: { storeBillingAppUserId: event.userId } }));
  if (!user) throw new HttpError(404, "Store billing user not found");

  await prisma.user.update({
    where: { id: user.id },
    data: { storeBillingAppUserId: event.userId },
  });

  if (!event.active) {
    const updated = await prisma.user.update({
      where: { id: user.id },
      data: {
        membershipStatus: "canceled",
        membershipSource: user.membershipSource || "store",
      },
    });
    return updated;
  }

  const storeLabel =
    event.store === "APP_STORE" || event.store === "apple"
      ? "Apple In-App Purchase"
      : event.store === "PLAY_STORE" || event.store === "google"
        ? "Google Play Billing"
        : "Store billing";
  const activated = await activatePaidMembership({
    userId: user.id,
    source: "store",
    expiresAt: event.expiresAt || membershipExpiry(),
    methodLabel: storeLabel,
    stripeSessionId: event.transactionId ? `store_${event.transactionId}` : undefined,
    note: `Bunny membership via ${storeLabel}`,
  });
  return activated.user;
}

export async function syncRevenueCatSubscriber(userId: string) {
  const apiKey = revenueCatApiKey();
  if (!apiKey) return null;
  const response = await fetch(`https://api.revenuecat.com/v1/subscribers/${encodeURIComponent(userId)}`, {
    headers: { Authorization: `Bearer ${apiKey}` },
  });
  if (!response.ok) throw new HttpError(502, "Could not sync store billing status");
  const payload = (await response.json()) as {
    subscriber?: {
      entitlements?: Record<string, { expires_date?: string | null }>;
      subscriptions?: Record<string, { expires_date?: string | null; store?: string }>;
    };
  };
  const entitlements = Object.values(payload.subscriber?.entitlements || {});
  const activeEntitlement = entitlements.find((item) => !item.expires_date || new Date(item.expires_date).getTime() > Date.now());
  const subscription = Object.values(payload.subscriber?.subscriptions || {})[0];
  return applyStoreBillingEvent({
    userId,
    active: Boolean(activeEntitlement),
    expiresAt: activeEntitlement?.expires_date ? new Date(activeEntitlement.expires_date) : membershipExpiry(),
    store: subscription?.store || "revenuecat",
  });
}

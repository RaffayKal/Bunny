import Stripe from "stripe";
import { env, stripeEnabled } from "../env.js";
import { HttpError } from "./http.js";

let client: Stripe | null = null;
let testClient: Stripe | null | undefined;

export function getStripe() {
  if (testClient !== undefined) return testClient;
  if (!stripeEnabled()) return null;
  if (!client) {
    client = new Stripe(env.stripeSecretKey);
  }
  return client;
}

export function stripeTokens(stripe: Stripe) {
  return (stripe as Stripe & {
    tokens: {
      create: (params: Record<string, unknown>) => Promise<{ id: string; card?: { brand?: string }; bank_account?: { bank_name?: string } }>;
      retrieve: (id: string) => Promise<{ id: string; card?: { brand?: string }; bank_account?: { bank_name?: string } }>;
    };
  }).tokens;
}

export function setStripeForTests(next: Stripe | null | undefined) {
  testClient = next;
}

export function stripeErrorMessage(err: unknown) {
  const stripeErr = err as { message?: string; raw?: { message?: string } };
  return String(stripeErr?.message || stripeErr?.raw?.message || "").trim();
}

export function stripeSetupError(err: unknown) {
  if (err instanceof HttpError) return err;
  const message = stripeErrorMessage(err);
  if (message) {
    return new HttpError(400, message, "STRIPE_SETUP_ERROR");
  }
  return new HttpError(400, "Could not save that payment method with Stripe. Please try again.", "STRIPE_SETUP_ERROR");
}

export function stripeConnectError(err: unknown) {
  const stripeErr = err as { type?: string; code?: string; message?: string; raw?: { message?: string } };
  const message = String(stripeErr?.message || stripeErr?.raw?.message || "").trim();
  if (/signed up for Connect|Connect is not enabled|only create new accounts if you've signed up for Connect/i.test(message)) {
    return new HttpError(
      400,
      "Stripe Connect is not enabled on this Bunny platform account yet. Link a payout bank, or try Connect again after Stripe Connect is turned on.",
      "STRIPE_CONNECT_UNAVAILABLE",
    );
  }
  if (message) {
    return new HttpError(400, message, "STRIPE_CONNECT_ERROR");
  }
  return new HttpError(502, "Could not start Stripe Connect payout setup. Please try again.", "STRIPE_CONNECT_ERROR");
}

import Stripe from "stripe";
import { env, stripeEnabled } from "../env.js";

let client: Stripe | null = null;

export function getStripe() {
  if (!stripeEnabled()) return null;
  if (!client) {
    client = new Stripe(env.stripeSecretKey);
  }
  return client;
}

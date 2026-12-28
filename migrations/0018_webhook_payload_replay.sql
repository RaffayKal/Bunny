-- Store Stripe webhook payloads so the Control Center can replay a delivery.
ALTER TABLE "StripeWebhookEvent" ADD COLUMN "payload" TEXT NOT NULL DEFAULT '';

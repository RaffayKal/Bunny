-- Marketplace in-person meetup PIN plus Bunny-protected escrow for shipped or opted-in sales.
-- Safe to re-run for CREATE TABLE / INDEX statements. SQLite ADD COLUMN is applied once.

CREATE TABLE IF NOT EXISTS "marketplace_meetups" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "listingId" TEXT NOT NULL,
    "buyerId" TEXT NOT NULL,
    "sellerId" TEXT NOT NULL,
    "offerId" TEXT,
    "amountCents" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'reserved',
    "handoffPin" TEXT NOT NULL DEFAULT '',
    "handedOffAt" DATETIME,
    "cancelledBy" TEXT NOT NULL DEFAULT '',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "marketplace_meetups_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "marketplace_listings" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "marketplace_meetups_buyerId_fkey" FOREIGN KEY ("buyerId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "marketplace_meetups_sellerId_fkey" FOREIGN KEY ("sellerId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "marketplace_orders" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "listingId" TEXT NOT NULL,
    "buyerId" TEXT NOT NULL,
    "sellerId" TEXT NOT NULL,
    "offerId" TEXT,
    "amountCents" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "fulfillment" TEXT NOT NULL DEFAULT 'pickup',
    "status" TEXT NOT NULL DEFAULT 'funded',
    "handoffPin" TEXT NOT NULL DEFAULT '',
    "trackingNumber" TEXT NOT NULL DEFAULT '',
    "carrier" TEXT NOT NULL DEFAULT '',
    "shippedAt" DATETIME,
    "deliveredAt" DATETIME,
    "handedOffAt" DATETIME,
    "signOffDeadline" DATETIME,
    "cancelledBy" TEXT NOT NULL DEFAULT '',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "marketplace_orders_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "marketplace_listings" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "marketplace_orders_buyerId_fkey" FOREIGN KEY ("buyerId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "marketplace_orders_sellerId_fkey" FOREIGN KEY ("sellerId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "marketplace_payments" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "orderId" TEXT NOT NULL,
    "listingId" TEXT NOT NULL,
    "buyerId" TEXT NOT NULL,
    "sellerId" TEXT NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "status" TEXT NOT NULL DEFAULT 'held_in_escrow',
    "receiptNumber" TEXT NOT NULL,
    "stripePaymentIntentId" TEXT,
    "stripeTransferId" TEXT,
    "refundedAmountCents" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "releasedAt" DATETIME,
    "refundedAt" DATETIME,
    CONSTRAINT "marketplace_payments_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "marketplace_orders" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "marketplace_payments_buyerId_fkey" FOREIGN KEY ("buyerId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "marketplace_payments_sellerId_fkey" FOREIGN KEY ("sellerId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "marketplace_disputes" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "orderId" TEXT NOT NULL,
    "listingId" TEXT NOT NULL,
    "openedById" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "details" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'open',
    "resolution" TEXT NOT NULL DEFAULT '',
    "resolutionNote" TEXT NOT NULL DEFAULT '',
    "refundAmountCents" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" DATETIME,
    "resolvedById" TEXT,
    CONSTRAINT "marketplace_disputes_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "marketplace_orders" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "marketplace_disputes_openedById_fkey" FOREIGN KEY ("openedById") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "marketplace_reviews" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "meetupId" TEXT,
    "orderId" TEXT,
    "listingId" TEXT NOT NULL,
    "reviewerId" TEXT NOT NULL,
    "revieweeId" TEXT NOT NULL,
    "rating" INTEGER NOT NULL,
    "comment" TEXT NOT NULL DEFAULT '',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "marketplace_reviews_meetupId_fkey" FOREIGN KEY ("meetupId") REFERENCES "marketplace_meetups" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "marketplace_reviews_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "marketplace_orders" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "marketplace_reviews_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "marketplace_listings" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "marketplace_reviews_reviewerId_fkey" FOREIGN KEY ("reviewerId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "marketplace_reviews_revieweeId_fkey" FOREIGN KEY ("revieweeId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "marketplace_blocks" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "blockerId" TEXT NOT NULL,
    "blockedId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "marketplace_blocks_blockerId_fkey" FOREIGN KEY ("blockerId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "marketplace_blocks_blockedId_fkey" FOREIGN KEY ("blockedId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "marketplace_meetups_listingId_status_idx" ON "marketplace_meetups"("listingId", "status");
CREATE INDEX IF NOT EXISTS "marketplace_meetups_buyerId_createdAt_idx" ON "marketplace_meetups"("buyerId", "createdAt");
CREATE INDEX IF NOT EXISTS "marketplace_meetups_sellerId_createdAt_idx" ON "marketplace_meetups"("sellerId", "createdAt");
CREATE INDEX IF NOT EXISTS "marketplace_orders_listingId_status_idx" ON "marketplace_orders"("listingId", "status");
CREATE INDEX IF NOT EXISTS "marketplace_orders_buyerId_createdAt_idx" ON "marketplace_orders"("buyerId", "createdAt");
CREATE INDEX IF NOT EXISTS "marketplace_orders_sellerId_createdAt_idx" ON "marketplace_orders"("sellerId", "createdAt");
CREATE UNIQUE INDEX IF NOT EXISTS "marketplace_payments_orderId_key" ON "marketplace_payments"("orderId");
CREATE UNIQUE INDEX IF NOT EXISTS "marketplace_payments_receiptNumber_key" ON "marketplace_payments"("receiptNumber");
CREATE INDEX IF NOT EXISTS "marketplace_payments_sellerId_status_idx" ON "marketplace_payments"("sellerId", "status");
CREATE INDEX IF NOT EXISTS "marketplace_payments_buyerId_createdAt_idx" ON "marketplace_payments"("buyerId", "createdAt");
CREATE UNIQUE INDEX IF NOT EXISTS "marketplace_disputes_orderId_key" ON "marketplace_disputes"("orderId");
CREATE INDEX IF NOT EXISTS "marketplace_disputes_status_createdAt_idx" ON "marketplace_disputes"("status", "createdAt");
CREATE INDEX IF NOT EXISTS "marketplace_disputes_listingId_idx" ON "marketplace_disputes"("listingId");
CREATE UNIQUE INDEX IF NOT EXISTS "marketplace_reviews_meetupId_reviewerId_key" ON "marketplace_reviews"("meetupId", "reviewerId");
CREATE UNIQUE INDEX IF NOT EXISTS "marketplace_reviews_orderId_reviewerId_key" ON "marketplace_reviews"("orderId", "reviewerId");
CREATE INDEX IF NOT EXISTS "marketplace_reviews_revieweeId_createdAt_idx" ON "marketplace_reviews"("revieweeId", "createdAt");
CREATE UNIQUE INDEX IF NOT EXISTS "marketplace_blocks_blockerId_blockedId_key" ON "marketplace_blocks"("blockerId", "blockedId");
CREATE INDEX IF NOT EXISTS "marketplace_blocks_blockedId_idx" ON "marketplace_blocks"("blockedId");
CREATE INDEX IF NOT EXISTS "marketplace_reports_status_createdAt_idx" ON "marketplace_reports"("status", "createdAt");

ALTER TABLE "marketplace_listing_photos" ADD COLUMN "legalHold" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "marketplace_listing_photos" ADD COLUMN "legalHoldReason" TEXT NOT NULL DEFAULT '';
CREATE INDEX IF NOT EXISTS "marketplace_listing_photos_legalHold_idx" ON "marketplace_listing_photos"("legalHold");

ALTER TABLE "marketplace_reports" ADD COLUMN "meetupId" TEXT;
ALTER TABLE "marketplace_reports" ADD COLUMN "resolution" TEXT NOT NULL DEFAULT '';
ALTER TABLE "marketplace_reports" ADD COLUMN "resolutionNote" TEXT NOT NULL DEFAULT '';
ALTER TABLE "marketplace_reports" ADD COLUMN "resolvedAt" DATETIME;
ALTER TABLE "marketplace_reports" ADD COLUMN "resolvedById" TEXT;

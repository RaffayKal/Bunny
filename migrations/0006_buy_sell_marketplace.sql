-- Buy & Sell Marketplace tables for existing D1 databases.
-- Fresh local databases use Prisma schema push. Apply this after 0004 (and 0005 if Dating is already live).

CREATE TABLE IF NOT EXISTS "marketplace_listings" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "sellerId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "priceCents" INTEGER NOT NULL DEFAULT 0,
    "negotiable" BOOLEAN NOT NULL DEFAULT false,
    "category" TEXT NOT NULL,
    "condition" TEXT NOT NULL,
    "fulfillment" TEXT NOT NULL,
    "country" TEXT NOT NULL DEFAULT 'US',
    "state" TEXT NOT NULL DEFAULT '',
    "county" TEXT NOT NULL DEFAULT '',
    "city" TEXT NOT NULL DEFAULT '',
    "sellerNote" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'draft',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "marketplace_listings_sellerId_fkey" FOREIGN KEY ("sellerId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "marketplace_listing_photos" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "listingId" TEXT NOT NULL,
    "uploadedById" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL DEFAULT 'image/jpeg',
    "filePath" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "isCover" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "marketplace_listing_photos_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "marketplace_listings" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "marketplace_listing_photos_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "marketplace_saves" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "listingId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "marketplace_saves_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "marketplace_saves_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "marketplace_listings" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "marketplace_offers" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "listingId" TEXT NOT NULL,
    "buyerId" TEXT NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "message" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'pending',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "marketplace_offers_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "marketplace_listings" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "marketplace_offers_buyerId_fkey" FOREIGN KEY ("buyerId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "marketplace_reports" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "listingId" TEXT NOT NULL,
    "reporterId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "details" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'open',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "marketplace_reports_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "marketplace_listings" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "marketplace_reports_reporterId_fkey" FOREIGN KEY ("reporterId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "marketplace_messages" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "listingId" TEXT NOT NULL,
    "senderId" TEXT NOT NULL,
    "recipientId" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "marketplace_messages_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "marketplace_listings" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "marketplace_messages_senderId_fkey" FOREIGN KEY ("senderId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "marketplace_messages_recipientId_fkey" FOREIGN KEY ("recipientId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "marketplace_listings_status_createdAt_idx" ON "marketplace_listings"("status", "createdAt");
CREATE INDEX IF NOT EXISTS "marketplace_listings_category_idx" ON "marketplace_listings"("category");
CREATE INDEX IF NOT EXISTS "marketplace_listings_country_city_idx" ON "marketplace_listings"("country", "city");
CREATE INDEX IF NOT EXISTS "marketplace_listings_county_idx" ON "marketplace_listings"("county");
CREATE INDEX IF NOT EXISTS "marketplace_listings_sellerId_idx" ON "marketplace_listings"("sellerId");
CREATE INDEX IF NOT EXISTS "marketplace_listing_photos_listingId_sortOrder_idx" ON "marketplace_listing_photos"("listingId", "sortOrder");
CREATE UNIQUE INDEX IF NOT EXISTS "marketplace_saves_userId_listingId_key" ON "marketplace_saves"("userId", "listingId");
CREATE INDEX IF NOT EXISTS "marketplace_saves_userId_createdAt_idx" ON "marketplace_saves"("userId", "createdAt");
CREATE UNIQUE INDEX IF NOT EXISTS "marketplace_offers_listingId_buyerId_key" ON "marketplace_offers"("listingId", "buyerId");
CREATE INDEX IF NOT EXISTS "marketplace_offers_listingId_status_idx" ON "marketplace_offers"("listingId", "status");
CREATE INDEX IF NOT EXISTS "marketplace_reports_listingId_status_idx" ON "marketplace_reports"("listingId", "status");
CREATE INDEX IF NOT EXISTS "marketplace_messages_listingId_createdAt_idx" ON "marketplace_messages"("listingId", "createdAt");

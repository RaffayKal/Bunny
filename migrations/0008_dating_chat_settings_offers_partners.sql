-- Dating private chats, notification dismissals, Offer Help posts, partner inquiries,
-- and account notification settings. Safe to re-run.

ALTER TABLE "User" ADD COLUMN "notifyEmail" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "User" ADD COLUMN "notifyInApp" BOOLEAN NOT NULL DEFAULT true;

CREATE TABLE IF NOT EXISTS "DatingChat" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userAId" TEXT NOT NULL,
    "userBId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "DatingChat_userAId_fkey" FOREIGN KEY ("userAId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "DatingChat_userBId_fkey" FOREIGN KEY ("userBId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "DatingChat_userAId_userBId_key" ON "DatingChat"("userAId", "userBId");
CREATE INDEX IF NOT EXISTS "DatingChat_userBId_idx" ON "DatingChat"("userBId");

CREATE TABLE IF NOT EXISTS "DatingMessage" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "chatId" TEXT NOT NULL,
    "senderId" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "DatingMessage_chatId_fkey" FOREIGN KEY ("chatId") REFERENCES "DatingChat" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "DatingMessage_senderId_fkey" FOREIGN KEY ("senderId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "DatingMessage_chatId_createdAt_idx" ON "DatingMessage"("chatId", "createdAt");

CREATE TABLE IF NOT EXISTS "NotificationDismissal" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "notificationId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "NotificationDismissal_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "NotificationDismissal_userId_notificationId_key" ON "NotificationDismissal"("userId", "notificationId");
CREATE INDEX IF NOT EXISTS "NotificationDismissal_userId_idx" ON "NotificationDismissal"("userId");

CREATE TABLE IF NOT EXISTS "HelpOffer" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "category" TEXT NOT NULL DEFAULT 'Custom',
    "categoryGroup" TEXT NOT NULL DEFAULT '',
    "country" TEXT NOT NULL DEFAULT 'US',
    "city" TEXT NOT NULL,
    "county" TEXT NOT NULL DEFAULT '',
    "postalCode" TEXT NOT NULL DEFAULT '',
    "rateType" TEXT NOT NULL DEFAULT 'flat',
    "rateAmount" REAL NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "status" TEXT NOT NULL DEFAULT 'open',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "HelpOffer_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "HelpOffer_status_createdAt_idx" ON "HelpOffer"("status", "createdAt");
CREATE INDEX IF NOT EXISTS "HelpOffer_userId_idx" ON "HelpOffer"("userId");
CREATE INDEX IF NOT EXISTS "HelpOffer_country_city_idx" ON "HelpOffer"("country", "city");

CREATE TABLE IF NOT EXISTS "PartnerInquiry" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "company" TEXT NOT NULL DEFAULT '',
    "inquiryType" TEXT NOT NULL DEFAULT 'advertising',
    "message" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS "PartnerInquiry_createdAt_idx" ON "PartnerInquiry"("createdAt");

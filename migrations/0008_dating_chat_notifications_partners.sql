-- Dating private match chats, persisted notification dismissals, partner inquiries,
-- and account notification preferences.
-- Safe to re-run: every object uses IF NOT EXISTS.

ALTER TABLE "User" ADD COLUMN "notifyEmail" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "User" ADD COLUMN "notifyInApp" BOOLEAN NOT NULL DEFAULT true;

CREATE TABLE IF NOT EXISTS "DatingMatch" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userAId" TEXT NOT NULL,
    "userBId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "DatingMatch_userAId_fkey" FOREIGN KEY ("userAId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "DatingMatch_userBId_fkey" FOREIGN KEY ("userBId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "DatingMatch_userAId_userBId_key" ON "DatingMatch"("userAId", "userBId");
CREATE INDEX IF NOT EXISTS "DatingMatch_userAId_idx" ON "DatingMatch"("userAId");
CREATE INDEX IF NOT EXISTS "DatingMatch_userBId_idx" ON "DatingMatch"("userBId");

CREATE TABLE IF NOT EXISTS "DatingMessage" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "matchId" TEXT NOT NULL,
    "senderId" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "DatingMessage_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "DatingMatch" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "DatingMessage_senderId_fkey" FOREIGN KEY ("senderId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "DatingMessage_matchId_createdAt_idx" ON "DatingMessage"("matchId", "createdAt");

CREATE TABLE IF NOT EXISTS "NotificationDismissal" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "notificationId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "NotificationDismissal_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "NotificationDismissal_userId_notificationId_key" ON "NotificationDismissal"("userId", "notificationId");
CREATE INDEX IF NOT EXISTS "NotificationDismissal_userId_idx" ON "NotificationDismissal"("userId");

CREATE TABLE IF NOT EXISTS "PartnerInquiry" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "company" TEXT NOT NULL DEFAULT '',
    "kind" TEXT NOT NULL DEFAULT 'advertising',
    "message" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PartnerInquiry_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "PartnerInquiry_createdAt_idx" ON "PartnerInquiry"("createdAt");

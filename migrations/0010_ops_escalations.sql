-- Bunny Desk owner escalations for Support, HR, Management, and Operations.
-- Safe to re-run: every object uses IF NOT EXISTS.

CREATE TABLE IF NOT EXISTS "OpsEscalation" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT,
    "contactEmail" TEXT,
    "contactName" TEXT,
    "category" TEXT NOT NULL,
    "priority" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "transcriptJson" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'open',
    "needsOwner" INTEGER NOT NULL DEFAULT 0,
    "ownerNotifiedAt" DATETIME,
    "resolutionNote" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "OpsEscalation_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "OpsEscalation_status_needsOwner_createdAt_idx" ON "OpsEscalation"("status", "needsOwner", "createdAt");

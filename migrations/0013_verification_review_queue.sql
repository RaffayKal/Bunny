-- Admin review queue for selfie identity verification.
-- Submitting a selfie creates a pending row. verifiedBadge is granted only after
-- an admin approves the submission, or after Stripe Identity completes.
-- Safe to re-run: every object uses IF NOT EXISTS.

CREATE TABLE IF NOT EXISTS "VerificationSubmission" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "selfieUrl" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "reviewedByUserId" TEXT,
    "reviewedAt" DATETIME,
    "rejectionReason" TEXT NOT NULL DEFAULT '',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "VerificationSubmission_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "VerificationSubmission_reviewedByUserId_fkey" FOREIGN KEY ("reviewedByUserId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "VerificationSubmission_status_createdAt_idx" ON "VerificationSubmission"("status", "createdAt");
CREATE INDEX IF NOT EXISTS "VerificationSubmission_userId_createdAt_idx" ON "VerificationSubmission"("userId", "createdAt");

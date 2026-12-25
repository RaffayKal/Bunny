-- Bunny D1 schema. Safe to re-run: every object uses IF NOT EXISTS.
PRAGMA foreign_keys = ON;

-- CreateTable
CREATE TABLE IF NOT EXISTS "User" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "country" TEXT NOT NULL DEFAULT 'US',
    "city" TEXT NOT NULL DEFAULT '',
    "postalCode" TEXT NOT NULL DEFAULT '',
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "bio" TEXT NOT NULL DEFAULT '',
    "skills" TEXT NOT NULL DEFAULT '[]',
    "offerServices" BOOLEAN NOT NULL DEFAULT false,
    "availability" TEXT NOT NULL DEFAULT '',
    "serviceExperience" TEXT NOT NULL DEFAULT '',
    "isAdmin" BOOLEAN NOT NULL DEFAULT false,
    "membershipStatus" TEXT NOT NULL DEFAULT 'none',
    "membershipExpiresAt" DATETIME,
    "membershipSource" TEXT,
    "stripeCustomerId" TEXT,
    "stripeSubscriptionId" TEXT,
    "stripeConnectAccountId" TEXT,
    "payoutAccountStatus" TEXT NOT NULL DEFAULT 'none',
    "payoutCashtag" TEXT NOT NULL DEFAULT '',
    "payoutBankNickname" TEXT NOT NULL DEFAULT '',
    "payoutBankName" TEXT NOT NULL DEFAULT '',
    "payoutAccountType" TEXT NOT NULL DEFAULT '',
    "payoutLast4" TEXT NOT NULL DEFAULT '',
    "payoutCountry" TEXT NOT NULL DEFAULT '',
    "payoutRail" TEXT NOT NULL DEFAULT '',
    "payoutBankToken" TEXT NOT NULL DEFAULT '',
    "availableToday" BOOLEAN NOT NULL DEFAULT false,
    "bringsOwnTools" BOOLEAN NOT NULL DEFAULT false,
    "hasTruckVan" BOOLEAN NOT NULL DEFAULT false,
    "noShowCount" INTEGER NOT NULL DEFAULT 0,
    "helperCancelCount" INTEGER NOT NULL DEFAULT 0,
    "suspended" BOOLEAN NOT NULL DEFAULT false,
    "suspendedAt" DATETIME,
    "suspendedReason" TEXT NOT NULL DEFAULT '',
    "verifiedBadge" BOOLEAN NOT NULL DEFAULT false,
    "backgroundCheckedBadge" BOOLEAN NOT NULL DEFAULT false,
    "backgroundCheckStatus" TEXT NOT NULL DEFAULT 'none',
    "checkrCandidateId" TEXT,
    "checkrReportId" TEXT,
    "storeBillingAppUserId" TEXT,
    "emailVerified" BOOLEAN NOT NULL DEFAULT false,
    "emailVerifiedAt" DATETIME,
    "stripeIdentitySessionId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "AuthToken" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" DATETIME NOT NULL,
    "usedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AuthToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "HelperService" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "title" TEXT NOT NULL DEFAULT '',
    "description" TEXT NOT NULL DEFAULT '',
    "isCustom" BOOLEAN NOT NULL DEFAULT false,
    "categoryGroup" TEXT NOT NULL DEFAULT '',
    "rateType" TEXT NOT NULL,
    "rateAmount" REAL NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "experience" TEXT NOT NULL DEFAULT '',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "HelperService_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "AppSetting" (
    "key" TEXT NOT NULL PRIMARY KEY,
    "value" TEXT NOT NULL
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "OwnerBankAccount" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "bankName" TEXT NOT NULL,
    "holderName" TEXT NOT NULL,
    "country" TEXT NOT NULL DEFAULT 'US',
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "rail" TEXT NOT NULL DEFAULT 'ach',
    "accountType" TEXT NOT NULL DEFAULT 'checking',
    "last4" TEXT NOT NULL,
    "bankToken" TEXT NOT NULL,
    "stripeBankAccountId" TEXT,
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "OwnerPayout" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "bankAccountId" TEXT,
    "amount" REAL NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "status" TEXT NOT NULL DEFAULT 'paid',
    "source" TEXT NOT NULL DEFAULT 'demo',
    "stripePayoutId" TEXT,
    "receiptNumber" TEXT NOT NULL,
    "bankName" TEXT NOT NULL DEFAULT '',
    "holderName" TEXT NOT NULL DEFAULT '',
    "last4" TEXT NOT NULL DEFAULT '',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "paidAt" DATETIME,
    CONSTRAINT "OwnerPayout_bankAccountId_fkey" FOREIGN KEY ("bankAccountId") REFERENCES "OwnerBankAccount" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "PlatformCategory" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "icon" TEXT NOT NULL DEFAULT '⭐',
    "group" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "AdminAuditLog" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "actorId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "targetType" TEXT NOT NULL,
    "targetId" TEXT NOT NULL DEFAULT '',
    "details" TEXT NOT NULL DEFAULT '',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AdminAuditLog_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "MembershipPayment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "referenceCode" TEXT NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'open',
    "source" TEXT NOT NULL DEFAULT 'in_app',
    "amount" REAL NOT NULL DEFAULT 0.99,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "methodLabel" TEXT NOT NULL DEFAULT '',
    "receiptNumber" TEXT,
    "stripeSessionId" TEXT,
    "stripeInvoiceId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "submittedAt" DATETIME,
    "paidAt" DATETIME,
    "reviewedAt" DATETIME,
    "reviewedById" TEXT,
    CONSTRAINT "MembershipPayment_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "SavedPaymentMethod" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "brand" TEXT NOT NULL DEFAULT '',
    "last4" TEXT NOT NULL DEFAULT '',
    "bankName" TEXT NOT NULL DEFAULT '',
    "accountType" TEXT NOT NULL DEFAULT '',
    "country" TEXT NOT NULL DEFAULT 'US',
    "rail" TEXT NOT NULL DEFAULT 'ach',
    "isDemo" BOOLEAN NOT NULL DEFAULT true,
    "isDefault" BOOLEAN NOT NULL DEFAULT true,
    "stripePaymentMethodId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SavedPaymentMethod_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "Job" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "posterId" TEXT NOT NULL,
    "hiredHelperId" TEXT,
    "title" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "categoryGroup" TEXT NOT NULL DEFAULT '',
    "isCustomRequest" BOOLEAN NOT NULL DEFAULT false,
    "description" TEXT NOT NULL,
    "country" TEXT NOT NULL DEFAULT 'US',
    "city" TEXT NOT NULL,
    "county" TEXT NOT NULL DEFAULT '',
    "neighborhood" TEXT NOT NULL DEFAULT '',
    "postalCode" TEXT NOT NULL,
    "address" TEXT NOT NULL DEFAULT '',
    "preferredDate" TEXT NOT NULL DEFAULT '',
    "preferredTime" TEXT NOT NULL DEFAULT '',
    "budgetType" TEXT NOT NULL,
    "budgetAmount" REAL NOT NULL,
    "hours" REAL,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "agreedAmount" REAL,
    "status" TEXT NOT NULL DEFAULT 'pending_acceptance',
    "checkInPin" TEXT NOT NULL DEFAULT '',
    "checkedInAt" DATETIME,
    "acceptedAt" DATETIME,
    "completionNote" TEXT NOT NULL DEFAULT '',
    "signOffDeadline" DATETIME,
    "cancelledBy" TEXT NOT NULL DEFAULT '',
    "noShow" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Job_posterId_fkey" FOREIGN KEY ("posterId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Job_hiredHelperId_fkey" FOREIGN KEY ("hiredHelperId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "Offer" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "jobId" TEXT NOT NULL,
    "helperId" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "rateNote" TEXT NOT NULL DEFAULT '',
    "proposedAmount" REAL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Offer_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "Job" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Offer_helperId_fkey" FOREIGN KEY ("helperId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "Message" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "jobId" TEXT NOT NULL,
    "senderId" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Message_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "Job" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Message_senderId_fkey" FOREIGN KEY ("senderId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "Review" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "jobId" TEXT NOT NULL,
    "reviewerId" TEXT NOT NULL,
    "revieweeId" TEXT NOT NULL,
    "rating" INTEGER NOT NULL,
    "comment" TEXT NOT NULL DEFAULT '',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Review_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "Job" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Review_reviewerId_fkey" FOREIGN KEY ("reviewerId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Review_revieweeId_fkey" FOREIGN KEY ("revieweeId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "JobPayment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "jobId" TEXT NOT NULL,
    "hirerId" TEXT NOT NULL,
    "workerId" TEXT NOT NULL,
    "amount" REAL NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "status" TEXT NOT NULL DEFAULT 'held_in_escrow',
    "receiptNumber" TEXT NOT NULL,
    "stripePaymentIntentId" TEXT,
    "stripeTransferId" TEXT,
    "refundedAmount" REAL NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "releasedAt" DATETIME,
    "refundedAt" DATETIME,
    CONSTRAINT "JobPayment_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "Job" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "JobPayment_hirerId_fkey" FOREIGN KEY ("hirerId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "JobPayment_workerId_fkey" FOREIGN KEY ("workerId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "JobPhoto" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "jobId" TEXT NOT NULL,
    "uploadedById" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL DEFAULT 'image/jpeg',
    "filePath" TEXT NOT NULL,
    "retentionExpiresAt" DATETIME,
    "legalHold" BOOLEAN NOT NULL DEFAULT false,
    "legalHoldReason" TEXT NOT NULL DEFAULT '',
    "legalHoldManual" BOOLEAN NOT NULL DEFAULT false,
    "hiddenFromUsers" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "JobPhoto_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "Job" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "JobPhoto_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "Dispute" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "jobId" TEXT NOT NULL,
    "hirerId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "details" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'open',
    "resolution" TEXT NOT NULL DEFAULT '',
    "resolutionNote" TEXT NOT NULL DEFAULT '',
    "refundAmount" REAL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" DATETIME,
    "resolvedById" TEXT,
    CONSTRAINT "Dispute_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "Job" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Dispute_hirerId_fkey" FOREIGN KEY ("hirerId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "StripeWebhookEvent" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "type" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "Favorite" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "hirerId" TEXT NOT NULL,
    "helperId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Favorite_hirerId_fkey" FOREIGN KEY ("hirerId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Favorite_helperId_fkey" FOREIGN KEY ("helperId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "User_email_key" ON "User"("email");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "AuthToken_tokenHash_idx" ON "AuthToken"("tokenHash");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "AuthToken_userId_type_idx" ON "AuthToken"("userId", "type");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "OwnerPayout_receiptNumber_key" ON "OwnerPayout"("receiptNumber");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "PlatformCategory_slug_key" ON "PlatformCategory"("slug");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "PlatformCategory_name_key" ON "PlatformCategory"("name");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "MembershipPayment_referenceCode_key" ON "MembershipPayment"("referenceCode");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "MembershipPayment_stripeSessionId_key" ON "MembershipPayment"("stripeSessionId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "MembershipPayment_stripeInvoiceId_key" ON "MembershipPayment"("stripeInvoiceId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "Offer_jobId_helperId_key" ON "Offer"("jobId", "helperId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "Review_jobId_reviewerId_key" ON "Review"("jobId", "reviewerId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "JobPayment_jobId_key" ON "JobPayment"("jobId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "JobPayment_receiptNumber_key" ON "JobPayment"("receiptNumber");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "JobPhoto_retentionExpiresAt_idx" ON "JobPhoto"("retentionExpiresAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "JobPhoto_legalHold_idx" ON "JobPhoto"("legalHold");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "JobPhoto_hiddenFromUsers_idx" ON "JobPhoto"("hiddenFromUsers");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "Dispute_jobId_key" ON "Dispute"("jobId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "Favorite_hirerId_helperId_key" ON "Favorite"("hirerId", "helperId");

-- CreateTable
CREATE TABLE IF NOT EXISTS "HireInterest" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "hirerId" TEXT NOT NULL,
    "helperId" TEXT NOT NULL,
    "serviceId" TEXT NOT NULL DEFAULT '',
    "category" TEXT NOT NULL,
    "city" TEXT NOT NULL DEFAULT '',
    "country" TEXT NOT NULL DEFAULT 'US',
    "status" TEXT NOT NULL DEFAULT 'pending',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "HireInterest_hirerId_fkey" FOREIGN KEY ("hirerId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "HireInterest_helperId_fkey" FOREIGN KEY ("helperId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "HireInterest_hirerId_helperId_category_key" ON "HireInterest"("hirerId", "helperId", "category");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "HireInterest_helperId_status_idx" ON "HireInterest"("helperId", "status");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Job_county_idx" ON "Job"("county");

-- CreateTable
CREATE TABLE IF NOT EXISTS "DatingProfile" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "bio" TEXT NOT NULL DEFAULT '',
    "age" INTEGER NOT NULL DEFAULT 0,
    "interests" TEXT NOT NULL DEFAULT '[]',
    "intentTags" TEXT NOT NULL DEFAULT '[]',
    "lookingFor" TEXT NOT NULL DEFAULT '',
    "promptQuestion" TEXT NOT NULL DEFAULT '',
    "promptAnswer" TEXT NOT NULL DEFAULT '',
    "country" TEXT NOT NULL DEFAULT 'US',
    "city" TEXT NOT NULL DEFAULT '',
    "county" TEXT NOT NULL DEFAULT '',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "lastActiveAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "DatingProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "DatingProfile_userId_key" ON "DatingProfile"("userId");
CREATE INDEX IF NOT EXISTS "DatingProfile_lastActiveAt_idx" ON "DatingProfile"("lastActiveAt");

CREATE TABLE IF NOT EXISTS "DatingPhoto" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "profileId" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL DEFAULT 'image/jpeg',
    "filePath" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "DatingPhoto_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "DatingProfile" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "DatingPhoto_profileId_sortOrder_idx" ON "DatingPhoto"("profileId", "sortOrder");

CREATE TABLE IF NOT EXISTS "DatingAction" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "fromUserId" TEXT NOT NULL,
    "toUserId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "introNote" TEXT NOT NULL DEFAULT '',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "DatingAction_fromUserId_fkey" FOREIGN KEY ("fromUserId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "DatingAction_toUserId_fkey" FOREIGN KEY ("toUserId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "DatingAction_fromUserId_toUserId_key" ON "DatingAction"("fromUserId", "toUserId");
CREATE INDEX IF NOT EXISTS "DatingAction_toUserId_action_idx" ON "DatingAction"("toUserId", "action");

CREATE TABLE IF NOT EXISTS "DatingReport" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "reporterId" TEXT NOT NULL,
    "reportedId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "details" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'open',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "DatingReport_reporterId_fkey" FOREIGN KEY ("reporterId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "DatingReport_reportedId_fkey" FOREIGN KEY ("reportedId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "DatingReport_reportedId_status_idx" ON "DatingReport"("reportedId", "status");

CREATE TABLE IF NOT EXISTS "DatingBlock" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "blockerId" TEXT NOT NULL,
    "blockedId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "DatingBlock_blockerId_fkey" FOREIGN KEY ("blockerId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "DatingBlock_blockedId_fkey" FOREIGN KEY ("blockedId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "DatingBlock_blockerId_blockedId_key" ON "DatingBlock"("blockerId", "blockedId");
CREATE INDEX IF NOT EXISTS "DatingBlock_blockedId_idx" ON "DatingBlock"("blockedId");


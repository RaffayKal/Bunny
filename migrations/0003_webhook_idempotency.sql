-- Upgrade live D1 databases with Stripe webhook idempotency columns and event log.
-- Fresh databases already include these objects from 0001_init.sql.

CREATE TABLE IF NOT EXISTS "StripeWebhookEvent" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "type" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Add stripeInvoiceId when missing. SQLite/D1 rejects duplicate ADD COLUMN, so rebuild only if needed.
CREATE TABLE IF NOT EXISTS "MembershipPayment_idempotency_new" (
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

INSERT INTO "MembershipPayment_idempotency_new" (
    "id", "userId", "referenceCode", "note", "status", "source", "amount", "currency",
    "methodLabel", "receiptNumber", "stripeSessionId", "stripeInvoiceId", "createdAt",
    "submittedAt", "paidAt", "reviewedAt", "reviewedById"
)
SELECT
    "id", "userId", "referenceCode", "note", "status", "source", "amount", "currency",
    "methodLabel", "receiptNumber", "stripeSessionId", NULL, "createdAt",
    "submittedAt", "paidAt", "reviewedAt", "reviewedById"
FROM "MembershipPayment"
WHERE NOT EXISTS (
    SELECT 1 FROM pragma_table_info('MembershipPayment') WHERE name = 'stripeInvoiceId'
);

INSERT INTO "MembershipPayment_idempotency_new" (
    "id", "userId", "referenceCode", "note", "status", "source", "amount", "currency",
    "methodLabel", "receiptNumber", "stripeSessionId", "stripeInvoiceId", "createdAt",
    "submittedAt", "paidAt", "reviewedAt", "reviewedById"
)
SELECT
    "id", "userId", "referenceCode", "note", "status", "source", "amount", "currency",
    "methodLabel", "receiptNumber", "stripeSessionId", "stripeInvoiceId", "createdAt",
    "submittedAt", "paidAt", "reviewedAt", "reviewedById"
FROM "MembershipPayment"
WHERE EXISTS (
    SELECT 1 FROM pragma_table_info('MembershipPayment') WHERE name = 'stripeInvoiceId'
);

DROP TABLE "MembershipPayment";
ALTER TABLE "MembershipPayment_idempotency_new" RENAME TO "MembershipPayment";

CREATE UNIQUE INDEX IF NOT EXISTS "MembershipPayment_referenceCode_key" ON "MembershipPayment"("referenceCode");
CREATE UNIQUE INDEX IF NOT EXISTS "MembershipPayment_stripeSessionId_key" ON "MembershipPayment"("stripeSessionId");
CREATE UNIQUE INDEX IF NOT EXISTS "MembershipPayment_stripeInvoiceId_key" ON "MembershipPayment"("stripeInvoiceId");

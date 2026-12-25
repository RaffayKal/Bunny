-- Upgrade live D1 databases that applied 0001 before Job.county existed.
-- Fresh databases already include county from 0001_init.sql.
-- D1/SQLite does not support ADD COLUMN IF NOT EXISTS, so this rebuild is idempotent:
-- it adds county when missing and preserves county values when the column already exists.

PRAGMA foreign_keys = OFF;

CREATE TABLE IF NOT EXISTS "Job_county_new" (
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

-- Live databases created from the original 0001 schema do not have county yet.
-- The INSERT below copies county when present by using a default of '' for upgraded rows.
INSERT INTO "Job_county_new" (
    "id", "posterId", "hiredHelperId", "title", "category", "categoryGroup", "isCustomRequest",
    "description", "country", "city", "county", "neighborhood", "postalCode", "address",
    "preferredDate", "preferredTime", "budgetType", "budgetAmount", "hours", "currency",
    "agreedAmount", "status", "checkInPin", "checkedInAt", "acceptedAt", "completionNote",
    "signOffDeadline", "cancelledBy", "noShow", "createdAt", "updatedAt"
)
SELECT
    "id", "posterId", "hiredHelperId", "title", "category", "categoryGroup", "isCustomRequest",
    "description", "country", "city", '', "neighborhood", "postalCode", "address",
    "preferredDate", "preferredTime", "budgetType", "budgetAmount", "hours", "currency",
    "agreedAmount", "status", "checkInPin", "checkedInAt", "acceptedAt", "completionNote",
    "signOffDeadline", "cancelledBy", "noShow", "createdAt", "updatedAt"
FROM "Job"
WHERE NOT EXISTS (
    SELECT 1 FROM pragma_table_info('Job') WHERE name = 'county'
);

INSERT INTO "Job_county_new" (
    "id", "posterId", "hiredHelperId", "title", "category", "categoryGroup", "isCustomRequest",
    "description", "country", "city", "county", "neighborhood", "postalCode", "address",
    "preferredDate", "preferredTime", "budgetType", "budgetAmount", "hours", "currency",
    "agreedAmount", "status", "checkInPin", "checkedInAt", "acceptedAt", "completionNote",
    "signOffDeadline", "cancelledBy", "noShow", "createdAt", "updatedAt"
)
SELECT
    "id", "posterId", "hiredHelperId", "title", "category", "categoryGroup", "isCustomRequest",
    "description", "country", "city", "county", "neighborhood", "postalCode", "address",
    "preferredDate", "preferredTime", "budgetType", "budgetAmount", "hours", "currency",
    "agreedAmount", "status", "checkInPin", "checkedInAt", "acceptedAt", "completionNote",
    "signOffDeadline", "cancelledBy", "noShow", "createdAt", "updatedAt"
FROM "Job"
WHERE EXISTS (
    SELECT 1 FROM pragma_table_info('Job') WHERE name = 'county'
);

DROP TABLE "Job";
ALTER TABLE "Job_county_new" RENAME TO "Job";

-- Equivalent live upgrade for databases that still lack the column:
-- ALTER TABLE "Job" ADD COLUMN "county" TEXT NOT NULL DEFAULT '';
CREATE INDEX IF NOT EXISTS "Job_county_idx" ON "Job"("county");

PRAGMA foreign_keys = ON;

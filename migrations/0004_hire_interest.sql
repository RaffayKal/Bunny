-- Record hirer interest in a helper without creating a paid booking.
-- Fresh databases already include this table from 0001_init.sql.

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

CREATE UNIQUE INDEX IF NOT EXISTS "HireInterest_hirerId_helperId_category_key" ON "HireInterest"("hirerId", "helperId", "category");
CREATE INDEX IF NOT EXISTS "HireInterest_helperId_status_idx" ON "HireInterest"("helperId", "status");

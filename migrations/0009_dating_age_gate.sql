-- Hard 18+ Dating gate: store Date of Birth and age verification timestamps.
-- Safe to re-run on SQLite/D1 only when columns are absent; apply once per database.

ALTER TABLE "User" ADD COLUMN "dateOfBirth" TEXT NOT NULL DEFAULT '';
ALTER TABLE "User" ADD COLUMN "ageVerifiedAt" DATETIME;

ALTER TABLE "DatingProfile" ADD COLUMN "dateOfBirth" TEXT NOT NULL DEFAULT '';
ALTER TABLE "DatingProfile" ADD COLUMN "ageVerifiedAt" DATETIME;

-- Optional precise coordinates for closest-first discovery.
-- Custom requests are stored on Job, so Job covers both paid jobs and custom requests.
-- D1 records applied migrations, so this file runs once. Columns are nullable for existing rows.

ALTER TABLE "User" ADD COLUMN "latitude" REAL;
ALTER TABLE "User" ADD COLUMN "longitude" REAL;

ALTER TABLE "Job" ADD COLUMN "latitude" REAL;
ALTER TABLE "Job" ADD COLUMN "longitude" REAL;

ALTER TABLE "DatingProfile" ADD COLUMN "latitude" REAL;
ALTER TABLE "DatingProfile" ADD COLUMN "longitude" REAL;

ALTER TABLE "marketplace_listings" ADD COLUMN "latitude" REAL;
ALTER TABLE "marketplace_listings" ADD COLUMN "longitude" REAL;

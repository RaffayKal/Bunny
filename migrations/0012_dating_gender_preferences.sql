-- Structured Dating gender and interested-in preferences for two-way matching.
-- Existing DatingProfile rows stay intact. Empty defaults mean the member still
-- needs to confirm "I am a" and "Interested in" before Discover shows cards.
-- D1 records applied migrations, so this file runs once per database.
-- Safe defaults keep current profiles readable until the member completes setup.

ALTER TABLE "DatingProfile" ADD COLUMN "gender" TEXT NOT NULL DEFAULT '';
ALTER TABLE "DatingProfile" ADD COLUMN "interestedIn" TEXT NOT NULL DEFAULT '[]';

CREATE INDEX IF NOT EXISTS "DatingProfile_gender_idx" ON "DatingProfile"("gender");

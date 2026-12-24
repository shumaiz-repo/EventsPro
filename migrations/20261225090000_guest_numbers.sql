-- Made by scripts/amplify-migrations.mjs from prisma/migrations/20261225090000_guest_numbers. Do not edit.
-- Invited by a call or in person, and marked by hand.
ALTER TYPE "InviteStatus" ADD VALUE 'MANUAL';

-- A WhatsApp number that differs from the calling number. Empty means it is the same one.
ALTER TABLE "Guest" ADD COLUMN "waRaw" TEXT,
ADD COLUMN "waE164" TEXT,
ADD COLUMN "waMatchKey" TEXT;

CREATE INDEX "Guest_functionId_waMatchKey_idx" ON "Guest"("functionId", "waMatchKey");

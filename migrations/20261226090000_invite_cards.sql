-- Made by scripts/amplify-migrations.mjs from prisma/migrations/20261226090000_invite_cards. Do not edit.
-- Invitation cards: an uploaded PDF or picture, or a link to a digital card.
CREATE TABLE "InviteCard" (
    "id" TEXT NOT NULL,
    "functionId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "url" TEXT,
    "token" TEXT NOT NULL,
    "mime" TEXT,
    "size" INTEGER,
    "data" BYTEA,
    "createdByMembershipId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InviteCard_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "InviteCard_token_key" ON "InviteCard"("token");

CREATE INDEX "InviteCard_functionId_idx" ON "InviteCard"("functionId");

ALTER TABLE "InviteCard" ADD CONSTRAINT "InviteCard_functionId_fkey" FOREIGN KEY ("functionId") REFERENCES "Function"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- The guest's private link is left out of messages unless the organiser wants it. Events that already collect replies keep it.
ALTER TABLE "Function" ADD COLUMN "inviteGuestLink" BOOLEAN NOT NULL DEFAULT false;
UPDATE "Function" SET "inviteGuestLink" = true WHERE "rsvpEnabled";

-- How the guest was invited: WHATSAPP, SMS, CALL or IN_PERSON. Empty when nobody said.
ALTER TABLE "Guest" ADD COLUMN "invitedVia" TEXT;
UPDATE "Guest" SET "invitedVia" = 'WHATSAPP' WHERE "inviteStatus" IN ('SHARED', 'SENT', 'DELIVERED', 'READ');

ALTER TABLE "GuestMessage" ADD COLUMN "cardName" TEXT;

-- Only the app reads these tables
ALTER TABLE "InviteCard" ENABLE ROW LEVEL SECURITY;

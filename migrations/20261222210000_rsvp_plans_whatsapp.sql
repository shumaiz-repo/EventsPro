-- Made by scripts/amplify-migrations.mjs from prisma/migrations/20261222210000_rsvp_plans_whatsapp. Do not edit.
-- CreateEnum
CREATE TYPE "EventStatus" AS ENUM ('ACTIVE', 'POSTPONED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "RsvpStatus" AS ENUM ('PENDING', 'YES', 'NO', 'MAYBE');

-- CreateEnum
CREATE TYPE "ArrangementStatus" AS ENUM ('NEW', 'IN_PROGRESS', 'ARRANGED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "MessageDirection" AS ENUM ('IN', 'OUT');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "InviteStatus" ADD VALUE 'SHARED';
ALTER TYPE "InviteStatus" ADD VALUE 'SENDING';
ALTER TYPE "InviteStatus" ADD VALUE 'SENT';
ALTER TYPE "InviteStatus" ADD VALUE 'DELIVERED';
ALTER TYPE "InviteStatus" ADD VALUE 'READ';
ALTER TYPE "InviteStatus" ADD VALUE 'FAILED';

-- AlterEnum
ALTER TYPE "Role" ADD VALUE 'OWNER';

-- AlterTable
ALTER TABLE "Function" ADD COLUMN     "askAll" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "askSpecial" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "customQuestions" JSONB,
ADD COLUMN     "eventStatus" "EventStatus" NOT NULL DEFAULT 'ACTIVE',
ADD COLUMN     "guestMessages" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "inviteText" TEXT,
ADD COLUMN     "passEnabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "planKey" TEXT NOT NULL DEFAULT 'FREE',
ADD COLUMN     "planRequest" TEXT,
ADD COLUMN     "planUntil" DATE,
ADD COLUMN     "rsvpDeadline" DATE,
ADD COLUMN     "rsvpEnabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "rsvpLimitToInvited" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "statusNote" TEXT,
ADD COLUMN     "timeZone" TEXT NOT NULL DEFAULT 'Asia/Kolkata';

-- AlterTable
ALTER TABLE "FunctionEntitlement" DROP COLUMN "canBuildCards",
DROP COLUMN "canExportCsv",
DROP COLUMN "canSendInvites",
ADD COLUMN     "maxGuests" INTEGER,
ALTER COLUMN "maxApprovedMembers" DROP NOT NULL,
ALTER COLUMN "maxApprovedMembers" DROP DEFAULT,
ALTER COLUMN "maxSubFunctions" DROP NOT NULL,
ALTER COLUMN "maxSubFunctions" DROP DEFAULT;

-- AlterTable
ALTER TABLE "Guest" ADD COLUMN     "askExtra" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "invitedAt" TIMESTAMP(3),
ADD COLUMN     "isSpecial" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "passToken" TEXT,
ADD COLUMN     "preferences" JSONB,
ADD COLUMN     "rsvpAt" TIMESTAMP(3),
ADD COLUMN     "rsvpGents" INTEGER,
ADD COLUMN     "rsvpHeadcount" INTEGER,
ADD COLUMN     "rsvpKids" INTEGER,
ADD COLUMN     "rsvpLadies" INTEGER,
ADD COLUMN     "rsvpStatus" "RsvpStatus" NOT NULL DEFAULT 'PENDING',
ADD COLUMN     "rsvpToken" TEXT,
ADD COLUMN     "rsvpVia" TEXT,
ADD COLUMN     "waOptOut" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "GuestSubFunction" ADD COLUMN     "rsvp" "RsvpStatus" NOT NULL DEFAULT 'PENDING';

-- AlterTable
ALTER TABLE "Membership" ADD COLUMN     "canCheckIn" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "Arrangement" (
    "id" TEXT NOT NULL,
    "functionId" TEXT NOT NULL,
    "guestId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "status" "ArrangementStatus" NOT NULL DEFAULT 'NEW',
    "assigneeId" TEXT,
    "note" TEXT,
    "guestNote" TEXT,
    "changed" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Arrangement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GuestMessage" (
    "id" TEXT NOT NULL,
    "functionId" TEXT NOT NULL,
    "guestId" TEXT NOT NULL,
    "direction" "MessageDirection" NOT NULL,
    "kind" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "waMessageId" TEXT,
    "status" TEXT,
    "error" TEXT,
    "createdByMembershipId" TEXT,
    "readAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GuestMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CheckIn" (
    "id" TEXT NOT NULL,
    "functionId" TEXT NOT NULL,
    "guestId" TEXT NOT NULL,
    "subFunctionId" TEXT NOT NULL,
    "count" INTEGER NOT NULL,
    "membershipId" TEXT NOT NULL,
    "undoneAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CheckIn_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WhatsAppConnection" (
    "id" TEXT NOT NULL,
    "functionId" TEXT NOT NULL,
    "phoneNumberId" TEXT NOT NULL,
    "wabaId" TEXT NOT NULL,
    "displayNumber" TEXT,
    "verifiedName" TEXT,
    "tokenBox" TEXT NOT NULL,
    "appSecretBox" TEXT NOT NULL,
    "verifyToken" TEXT NOT NULL,
    "webhookSeenAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WhatsAppConnection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SitePlan" (
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "price" DECIMAL(10,2),
    "maxGuests" INTEGER,
    "maxApprovedMembers" INTEGER NOT NULL,
    "maxSubFunctions" INTEGER NOT NULL,
    "features" TEXT[],
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SitePlan_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "SiteSetting" (
    "id" TEXT NOT NULL DEFAULT 'site',
    "openSignup" BOOLEAN NOT NULL DEFAULT false,
    "maxEventsPerUser" INTEGER NOT NULL DEFAULT 3,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SiteSetting_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Arrangement_functionId_status_idx" ON "Arrangement"("functionId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Arrangement_guestId_type_key" ON "Arrangement"("guestId", "type");

-- CreateIndex
CREATE UNIQUE INDEX "GuestMessage_waMessageId_key" ON "GuestMessage"("waMessageId");

-- CreateIndex
CREATE INDEX "GuestMessage_functionId_createdAt_idx" ON "GuestMessage"("functionId", "createdAt");

-- CreateIndex
CREATE INDEX "GuestMessage_guestId_createdAt_idx" ON "GuestMessage"("guestId", "createdAt");

-- CreateIndex
CREATE INDEX "CheckIn_functionId_subFunctionId_idx" ON "CheckIn"("functionId", "subFunctionId");

-- CreateIndex
CREATE INDEX "CheckIn_guestId_idx" ON "CheckIn"("guestId");

-- CreateIndex
CREATE UNIQUE INDEX "WhatsAppConnection_functionId_key" ON "WhatsAppConnection"("functionId");

-- CreateIndex
CREATE INDEX "WhatsAppConnection_phoneNumberId_idx" ON "WhatsAppConnection"("phoneNumberId");

-- CreateIndex
CREATE UNIQUE INDEX "Guest_rsvpToken_key" ON "Guest"("rsvpToken");

-- CreateIndex
CREATE UNIQUE INDEX "Guest_passToken_key" ON "Guest"("passToken");

-- CreateIndex
CREATE INDEX "Guest_functionId_rsvpStatus_idx" ON "Guest"("functionId", "rsvpStatus");

-- AddForeignKey
ALTER TABLE "Arrangement" ADD CONSTRAINT "Arrangement_functionId_fkey" FOREIGN KEY ("functionId") REFERENCES "Function"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Arrangement" ADD CONSTRAINT "Arrangement_guestId_fkey" FOREIGN KEY ("guestId") REFERENCES "Guest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Arrangement" ADD CONSTRAINT "Arrangement_assigneeId_fkey" FOREIGN KEY ("assigneeId") REFERENCES "Membership"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GuestMessage" ADD CONSTRAINT "GuestMessage_functionId_fkey" FOREIGN KEY ("functionId") REFERENCES "Function"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GuestMessage" ADD CONSTRAINT "GuestMessage_guestId_fkey" FOREIGN KEY ("guestId") REFERENCES "Guest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CheckIn" ADD CONSTRAINT "CheckIn_functionId_fkey" FOREIGN KEY ("functionId") REFERENCES "Function"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CheckIn" ADD CONSTRAINT "CheckIn_guestId_fkey" FOREIGN KEY ("guestId") REFERENCES "Guest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CheckIn" ADD CONSTRAINT "CheckIn_subFunctionId_fkey" FOREIGN KEY ("subFunctionId") REFERENCES "SubFunction"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CheckIn" ADD CONSTRAINT "CheckIn_membershipId_fkey" FOREIGN KEY ("membershipId") REFERENCES "Membership"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WhatsAppConnection" ADD CONSTRAINT "WhatsAppConnection_functionId_fkey" FOREIGN KEY ("functionId") REFERENCES "Function"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Events made before plans existed keep every feature.
UPDATE "Function" SET "planKey" = 'PRO';

-- The old default limits now come from the plan. Limits someone changed stay.
UPDATE "FunctionEntitlement" SET "maxApprovedMembers" = NULL WHERE "maxApprovedMembers" = 50;
UPDATE "FunctionEntitlement" SET "maxSubFunctions" = NULL WHERE "maxSubFunctions" = 10;

-- Only the app reads these tables
ALTER TABLE "Arrangement" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "GuestMessage" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "CheckIn" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "WhatsAppConnection" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "SitePlan" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "SiteSetting" ENABLE ROW LEVEL SECURITY;

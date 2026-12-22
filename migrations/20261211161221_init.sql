-- Made by scripts/amplify-migrations.mjs from prisma/migrations/20261211161221_init. Do not edit.
-- CreateEnum
CREATE TYPE "Role" AS ENUM ('SUPER_ADMIN', 'FUNCTION_MANAGER', 'CONTRIBUTOR');

-- CreateEnum
CREATE TYPE "MembershipStatus" AS ENUM ('PENDING', 'APPROVED', 'BLOCKED');

-- CreateEnum
CREATE TYPE "PlanStatus" AS ENUM ('DRAFT', 'VERIFIED', 'EXCLUDED');

-- CreateEnum
CREATE TYPE "InviteStatus" AS ENUM ('NOT_STARTED');

-- CreateEnum
CREATE TYPE "Channel" AS ENUM ('WHATSAPP', 'SMS', 'EMAIL', 'IN_PERSON');

-- CreateEnum
CREATE TYPE "RelativeSide" AS ENUM ('BRIDE', 'GROOM', 'HOST');

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "name" TEXT,
    "email" TEXT,
    "emailVerified" TIMESTAMP(3),
    "image" TEXT,
    "isSuperAdmin" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Account" (
    "userId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "providerAccountId" TEXT NOT NULL,
    "refresh_token" TEXT,
    "access_token" TEXT,
    "expires_at" INTEGER,
    "token_type" TEXT,
    "scope" TEXT,
    "id_token" TEXT,
    "session_state" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Account_pkey" PRIMARY KEY ("provider","providerAccountId")
);

-- CreateTable
CREATE TABLE "Session" (
    "sessionToken" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "expires" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL
);

-- CreateTable
CREATE TABLE "VerificationToken" (
    "identifier" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "expires" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VerificationToken_pkey" PRIMARY KEY ("identifier","token")
);

-- CreateTable
CREATE TABLE "Function" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "eventDate" DATE NOT NULL,
    "venueName" TEXT NOT NULL,
    "venueCity" TEXT NOT NULL,
    "hostName" TEXT NOT NULL,
    "hostPhone" TEXT,
    "notes" TEXT,
    "defaultCountryCode" TEXT NOT NULL DEFAULT '+91',
    "kidsAgeLimit" INTEGER NOT NULL DEFAULT 12,
    "kidPlateFactor" DOUBLE PRECISION NOT NULL DEFAULT 0.5,
    "foodBufferPct" INTEGER NOT NULL DEFAULT 10,
    "isListFinalized" BOOLEAN NOT NULL DEFAULT false,
    "createdByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Function_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FunctionEntitlement" (
    "id" TEXT NOT NULL,
    "functionId" TEXT NOT NULL,
    "maxApprovedMembers" INTEGER NOT NULL DEFAULT 50,
    "maxSubFunctions" INTEGER NOT NULL DEFAULT 10,
    "canExportCsv" BOOLEAN NOT NULL DEFAULT true,
    "canSendInvites" BOOLEAN NOT NULL DEFAULT false,
    "canBuildCards" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FunctionEntitlement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FunctionProfile" (
    "id" TEXT NOT NULL,
    "functionId" TEXT NOT NULL,
    "brideName" TEXT,
    "brideFatherName" TEXT,
    "brideMotherName" TEXT,
    "brideHouseName" TEXT,
    "bridePlace" TEXT,
    "groomName" TEXT,
    "groomFatherName" TEXT,
    "groomMotherName" TEXT,
    "groomHouseName" TEXT,
    "groomPlace" TEXT,
    "invitationNote" TEXT,
    "rsvpContacts" JSONB,
    "extra" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FunctionProfile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FunctionRelative" (
    "id" TEXT NOT NULL,
    "functionId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "relation" TEXT NOT NULL,
    "side" "RelativeSide" NOT NULL,
    "showOnCard" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FunctionRelative_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SubFunction" (
    "id" TEXT NOT NULL,
    "functionId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "isMain" BOOLEAN NOT NULL DEFAULT false,
    "date" DATE,
    "startTime" TEXT,
    "venueName" TEXT,
    "venueAddress" TEXT,
    "mapUrl" TEXT,
    "notes" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SubFunction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Membership" (
    "id" TEXT NOT NULL,
    "functionId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" "Role" NOT NULL,
    "status" "MembershipStatus" NOT NULL,
    "displayName" TEXT NOT NULL,
    "canBrowseAllGuests" BOOLEAN NOT NULL DEFAULT false,
    "canSearchExistingByName" BOOLEAN NOT NULL DEFAULT false,
    "canSearchExistingByPhone" BOOLEAN NOT NULL DEFAULT false,
    "canVerifyGuests" BOOLEAN NOT NULL DEFAULT false,
    "joinedViaInviteId" TEXT,
    "approvedAt" TIMESTAMP(3),
    "approvedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Membership_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InviteLink" (
    "id" TEXT NOT NULL,
    "functionId" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "role" "Role" NOT NULL,
    "requiresApproval" BOOLEAN NOT NULL DEFAULT true,
    "label" TEXT,
    "expiresAt" TIMESTAMP(3),
    "maxUses" INTEGER,
    "useCount" INTEGER NOT NULL DEFAULT 0,
    "revokedAt" TIMESTAMP(3),
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InviteLink_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Category" (
    "id" TEXT NOT NULL,
    "functionId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "nameKey" TEXT NOT NULL,
    "createdByMembershipId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Category_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Location" (
    "id" TEXT NOT NULL,
    "functionId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "isHidden" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Location_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Guest" (
    "id" TEXT NOT NULL,
    "functionId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phoneRaw" TEXT NOT NULL,
    "phoneE164" TEXT NOT NULL,
    "phoneMatchKey" TEXT NOT NULL,
    "categoryId" TEXT,
    "locationId" TEXT,
    "expectedHeadcount" INTEGER NOT NULL DEFAULT 1,
    "gentsCount" INTEGER,
    "ladiesCount" INTEGER,
    "kidsCount" INTEGER,
    "notes" TEXT,
    "planStatus" "PlanStatus" NOT NULL DEFAULT 'DRAFT',
    "addedByMembershipId" TEXT NOT NULL,
    "importBatchId" TEXT,
    "possibleDuplicateOfId" TEXT,
    "inviteStatus" "InviteStatus" NOT NULL DEFAULT 'NOT_STARTED',
    "preferredChannel" "Channel",
    "inviteMeta" JSONB,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Guest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GuestSubFunction" (
    "id" TEXT NOT NULL,
    "functionId" TEXT NOT NULL,
    "guestId" TEXT NOT NULL,
    "subFunctionId" TEXT NOT NULL,

    CONSTRAINT "GuestSubFunction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ImportBatch" (
    "id" TEXT NOT NULL,
    "functionId" TEXT NOT NULL,
    "membershipId" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "rowCount" INTEGER NOT NULL,
    "addedCount" INTEGER NOT NULL,
    "skippedCount" INTEGER NOT NULL,
    "errorCount" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ImportBatch_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "Session_sessionToken_key" ON "Session"("sessionToken");

-- CreateIndex
CREATE UNIQUE INDEX "FunctionEntitlement_functionId_key" ON "FunctionEntitlement"("functionId");

-- CreateIndex
CREATE UNIQUE INDEX "FunctionProfile_functionId_key" ON "FunctionProfile"("functionId");

-- CreateIndex
CREATE INDEX "FunctionRelative_functionId_idx" ON "FunctionRelative"("functionId");

-- CreateIndex
CREATE UNIQUE INDEX "SubFunction_functionId_name_key" ON "SubFunction"("functionId", "name");

-- CreateIndex
CREATE INDEX "Membership_functionId_status_idx" ON "Membership"("functionId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Membership_functionId_userId_key" ON "Membership"("functionId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "InviteLink_token_key" ON "InviteLink"("token");

-- CreateIndex
CREATE INDEX "InviteLink_functionId_idx" ON "InviteLink"("functionId");

-- CreateIndex
CREATE UNIQUE INDEX "Category_functionId_nameKey_key" ON "Category"("functionId", "nameKey");

-- CreateIndex
CREATE UNIQUE INDEX "Location_functionId_name_key" ON "Location"("functionId", "name");

-- CreateIndex
CREATE INDEX "Guest_functionId_phoneMatchKey_idx" ON "Guest"("functionId", "phoneMatchKey");

-- CreateIndex
CREATE INDEX "Guest_functionId_addedByMembershipId_idx" ON "Guest"("functionId", "addedByMembershipId");

-- CreateIndex
CREATE INDEX "GuestSubFunction_functionId_subFunctionId_idx" ON "GuestSubFunction"("functionId", "subFunctionId");

-- CreateIndex
CREATE UNIQUE INDEX "GuestSubFunction_guestId_subFunctionId_key" ON "GuestSubFunction"("guestId", "subFunctionId");

-- AddForeignKey
ALTER TABLE "Account" ADD CONSTRAINT "Account_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Session" ADD CONSTRAINT "Session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FunctionEntitlement" ADD CONSTRAINT "FunctionEntitlement_functionId_fkey" FOREIGN KEY ("functionId") REFERENCES "Function"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FunctionProfile" ADD CONSTRAINT "FunctionProfile_functionId_fkey" FOREIGN KEY ("functionId") REFERENCES "Function"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FunctionRelative" ADD CONSTRAINT "FunctionRelative_functionId_fkey" FOREIGN KEY ("functionId") REFERENCES "Function"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubFunction" ADD CONSTRAINT "SubFunction_functionId_fkey" FOREIGN KEY ("functionId") REFERENCES "Function"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Membership" ADD CONSTRAINT "Membership_functionId_fkey" FOREIGN KEY ("functionId") REFERENCES "Function"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Membership" ADD CONSTRAINT "Membership_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InviteLink" ADD CONSTRAINT "InviteLink_functionId_fkey" FOREIGN KEY ("functionId") REFERENCES "Function"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Category" ADD CONSTRAINT "Category_functionId_fkey" FOREIGN KEY ("functionId") REFERENCES "Function"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Location" ADD CONSTRAINT "Location_functionId_fkey" FOREIGN KEY ("functionId") REFERENCES "Function"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Guest" ADD CONSTRAINT "Guest_functionId_fkey" FOREIGN KEY ("functionId") REFERENCES "Function"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Guest" ADD CONSTRAINT "Guest_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "Category"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Guest" ADD CONSTRAINT "Guest_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Guest" ADD CONSTRAINT "Guest_addedByMembershipId_fkey" FOREIGN KEY ("addedByMembershipId") REFERENCES "Membership"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Guest" ADD CONSTRAINT "Guest_importBatchId_fkey" FOREIGN KEY ("importBatchId") REFERENCES "ImportBatch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GuestSubFunction" ADD CONSTRAINT "GuestSubFunction_guestId_fkey" FOREIGN KEY ("guestId") REFERENCES "Guest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GuestSubFunction" ADD CONSTRAINT "GuestSubFunction_subFunctionId_fkey" FOREIGN KEY ("subFunctionId") REFERENCES "SubFunction"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ImportBatch" ADD CONSTRAINT "ImportBatch_functionId_fkey" FOREIGN KEY ("functionId") REFERENCES "Function"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ImportBatch" ADD CONSTRAINT "ImportBatch_membershipId_fkey" FOREIGN KEY ("membershipId") REFERENCES "Membership"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Only the app reads these tables
ALTER TABLE "User" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Account" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Session" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "VerificationToken" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Function" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "FunctionEntitlement" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "FunctionProfile" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "FunctionRelative" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "SubFunction" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Membership" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "InviteLink" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Category" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Location" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Guest" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "GuestSubFunction" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ImportBatch" ENABLE ROW LEVEL SECURITY;

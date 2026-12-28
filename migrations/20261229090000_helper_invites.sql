-- Made by scripts/amplify-migrations.mjs from prisma/migrations/20261229090000_helper_invites. Do not edit.
-- CreateTable
CREATE TABLE "HelperInvite" (
    "id" TEXT NOT NULL,
    "functionId" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phoneE164" TEXT NOT NULL,
    "userId" TEXT,
    "createdByMembershipId" TEXT NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "HelperInvite_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HelperSignIn" (
    "id" TEXT NOT NULL,
    "inviteId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "keyHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "verifiedAt" TIMESTAMP(3),
    "wrongNumberAt" TIMESTAMP(3),
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HelperSignIn_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "HelperInvite_token_key" ON "HelperInvite"("token");

-- CreateIndex
CREATE UNIQUE INDEX "HelperInvite_userId_key" ON "HelperInvite"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "HelperInvite_functionId_phoneE164_key" ON "HelperInvite"("functionId", "phoneE164");

-- CreateIndex
CREATE UNIQUE INDEX "HelperSignIn_code_key" ON "HelperSignIn"("code");

-- CreateIndex
CREATE UNIQUE INDEX "HelperSignIn_keyHash_key" ON "HelperSignIn"("keyHash");

-- CreateIndex
CREATE INDEX "HelperSignIn_inviteId_createdAt_idx" ON "HelperSignIn"("inviteId", "createdAt");

-- AddForeignKey
ALTER TABLE "HelperInvite" ADD CONSTRAINT "HelperInvite_functionId_fkey" FOREIGN KEY ("functionId") REFERENCES "Function"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HelperInvite" ADD CONSTRAINT "HelperInvite_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HelperSignIn" ADD CONSTRAINT "HelperSignIn_inviteId_fkey" FOREIGN KEY ("inviteId") REFERENCES "HelperInvite"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Only the app reads these tables
ALTER TABLE "HelperInvite" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "HelperSignIn" ENABLE ROW LEVEL SECURITY;

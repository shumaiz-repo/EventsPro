-- Made by scripts/amplify-migrations.mjs from prisma/migrations/20261224090000_drive_backup. Do not edit.
-- AlterTable
ALTER TABLE "Function" ADD COLUMN     "driveBackupAt" TIMESTAMP(3),
ADD COLUMN     "driveBackupBy" TEXT,
ADD COLUMN     "driveBackupUrl" TEXT;

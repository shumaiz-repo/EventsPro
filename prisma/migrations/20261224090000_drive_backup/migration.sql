-- AlterTable
ALTER TABLE "Function" ADD COLUMN     "driveBackupAt" TIMESTAMP(3),
ADD COLUMN     "driveBackupBy" TEXT,
ADD COLUMN     "driveBackupUrl" TEXT;

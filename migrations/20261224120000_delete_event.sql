-- Made by scripts/amplify-migrations.mjs from prisma/migrations/20261224120000_delete_event. Do not edit.
-- Assistant costs still count towards the monthly limit after their event is deleted.
-- DropForeignKey
ALTER TABLE "AiUsage" DROP CONSTRAINT "AiUsage_functionId_fkey";

-- AlterTable
ALTER TABLE "AiUsage" ALTER COLUMN "functionId" DROP NOT NULL;

-- AddForeignKey
ALTER TABLE "AiUsage" ADD CONSTRAINT "AiUsage_functionId_fkey" FOREIGN KEY ("functionId") REFERENCES "Function"("id") ON DELETE SET NULL ON UPDATE CASCADE;

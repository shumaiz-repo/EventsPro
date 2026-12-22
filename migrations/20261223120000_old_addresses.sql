-- Made by scripts/amplify-migrations.mjs from prisma/migrations/20261223120000_old_addresses. Do not edit.
-- AlterTable
ALTER TABLE "Function" ADD COLUMN     "oldSlugs" TEXT[] DEFAULT ARRAY[]::TEXT[];

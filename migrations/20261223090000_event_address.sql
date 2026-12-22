-- Made by scripts/amplify-migrations.mjs from prisma/migrations/20261223090000_event_address. Do not edit.
-- AlterTable
ALTER TABLE "Function" ADD COLUMN     "slug" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Function_slug_key" ON "Function"("slug");

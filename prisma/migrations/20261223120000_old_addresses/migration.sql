-- AlterTable
ALTER TABLE "Function" ADD COLUMN     "oldSlugs" TEXT[] DEFAULT ARRAY[]::TEXT[];

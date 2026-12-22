-- AlterTable
ALTER TABLE "Function" ADD COLUMN     "slug" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Function_slug_key" ON "Function"("slug");

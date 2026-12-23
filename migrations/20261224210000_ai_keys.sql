-- Made by scripts/amplify-migrations.mjs from prisma/migrations/20261224210000_ai_keys. Do not edit.
-- An organiser's own keys for the assistant, encrypted by the app.
CREATE TABLE "AiKey" (
    "id" TEXT NOT NULL,
    "functionId" TEXT NOT NULL,
    "provider" "AiProvider" NOT NULL,
    "keyBox" TEXT NOT NULL,
    "ending" TEXT NOT NULL,
    "addedBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AiKey_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AiKey_functionId_provider_key" ON "AiKey"("functionId", "provider");

-- AddForeignKey
ALTER TABLE "AiKey" ADD CONSTRAINT "AiKey_functionId_fkey" FOREIGN KEY ("functionId") REFERENCES "Function"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Costs on an organiser's own key do not count towards the site's limit.
ALTER TABLE "AiUsage" ADD COLUMN "ownKey" BOOLEAN NOT NULL DEFAULT false;

-- Only the site owner may let an event use the site's keys. Events that use them today keep doing so.
ALTER TABLE "Function" ADD COLUMN "aiSiteKey" BOOLEAN NOT NULL DEFAULT false;
UPDATE "Function" SET "aiSiteKey" = true WHERE "aiEnabled";

-- Only the app reads these tables
ALTER TABLE "AiKey" ENABLE ROW LEVEL SECURITY;

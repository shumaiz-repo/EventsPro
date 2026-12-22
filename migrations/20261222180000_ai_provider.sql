-- Made by scripts/amplify-migrations.mjs from prisma/migrations/20261222180000_ai_provider. Do not edit.
-- CreateEnum
CREATE TYPE "AiProvider" AS ENUM ('CLAUDE', 'GEMINI', 'CHATGPT');

-- AlterTable
ALTER TABLE "Function" ADD COLUMN     "aiProvider" "AiProvider" NOT NULL DEFAULT 'CLAUDE';

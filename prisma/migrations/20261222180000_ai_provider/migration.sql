-- CreateEnum
CREATE TYPE "AiProvider" AS ENUM ('CLAUDE', 'GEMINI', 'CHATGPT');

-- AlterTable
ALTER TABLE "Function" ADD COLUMN     "aiProvider" "AiProvider" NOT NULL DEFAULT 'CLAUDE';


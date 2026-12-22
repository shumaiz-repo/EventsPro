import { readJson, requireFunctionId, route } from "@/lib/http";
import { requireAccess } from "@/lib/access";
import { prisma } from "@/lib/db";
import { assertFeature } from "@/lib/entitlements";
import { askAssistant } from "@/lib/services/assistant";

export const maxDuration = 60;

export const POST = route(async (req) => {
  const access = await requireAccess(requireFunctionId(req));
  await assertFeature(prisma, access.fn.id, "ASSISTANT");
  return askAssistant(access, await readJson(req));
});

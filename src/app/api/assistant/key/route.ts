import { readJson, requireFunctionId, route } from "@/lib/http";
import { requireAccess } from "@/lib/access";
import { removeAiKey, saveAiKey } from "@/lib/services/ai-keys";

export const PUT = route(async (req) => saveAiKey(await requireAccess(requireFunctionId(req)), await readJson(req)));
export const DELETE = route(async (req) => removeAiKey(await requireAccess(requireFunctionId(req)), await readJson(req)));

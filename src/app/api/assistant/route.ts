import { readJson, requireFunctionId, route } from "@/lib/http";
import { requireAccess } from "@/lib/access";
import { askAssistant } from "@/lib/services/assistant";

export const maxDuration = 60;

export const POST = route(async (req) => askAssistant(await requireAccess(requireFunctionId(req)), await readJson(req)));

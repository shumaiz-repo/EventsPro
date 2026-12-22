import { readJson, requireFunctionId, route } from "@/lib/http";
import { requireAccess } from "@/lib/access";
import { createArrangement } from "@/lib/services/care";

export const POST = route(async (req) => createArrangement(await requireAccess(requireFunctionId(req)), await readJson(req)));

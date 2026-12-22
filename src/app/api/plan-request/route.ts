import { readJson, requireFunctionId, route } from "@/lib/http";
import { requireAccess } from "@/lib/access";
import { requestPlan } from "@/lib/services/plans";

export const POST = route(async (req) => requestPlan(await requireAccess(requireFunctionId(req)), await readJson(req)));

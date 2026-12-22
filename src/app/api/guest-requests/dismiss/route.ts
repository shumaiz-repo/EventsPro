import { readJson, requireFunctionId, route } from "@/lib/http";
import { requireAccess } from "@/lib/access";
import { dismissRequests } from "@/lib/services/requests";

export const POST = route(async (req) => dismissRequests(await requireAccess(requireFunctionId(req)), await readJson(req)));

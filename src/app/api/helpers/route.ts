import { readJson, requireFunctionId, route } from "@/lib/http";
import { requireAccess } from "@/lib/access";
import { createHelper, listHelpers } from "@/lib/services/helper-invites";

export const GET = route(async (req) => listHelpers(await requireAccess(requireFunctionId(req))));

export const POST = route(async (req) => createHelper(await requireAccess(requireFunctionId(req)), await readJson(req)));

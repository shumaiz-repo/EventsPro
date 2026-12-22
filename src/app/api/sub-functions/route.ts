import { readJson, requireFunctionId, route } from "@/lib/http";
import { requireAccess } from "@/lib/access";
import { createSubFunction, listSubFunctions } from "@/lib/services/setup";

export const GET = route(async (req) => ({
  subFunctions: await listSubFunctions(await requireAccess(requireFunctionId(req))),
}));

export const POST = route(async (req) => ({
  subFunction: await createSubFunction(await requireAccess(requireFunctionId(req)), await readJson(req)),
}));

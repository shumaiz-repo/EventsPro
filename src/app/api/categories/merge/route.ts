import { readJson, requireFunctionId, route } from "@/lib/http";
import { requireAccess } from "@/lib/access";
import { mergeCategories } from "@/lib/services/setup";

export const POST = route(async (req) =>
  mergeCategories(await requireAccess(requireFunctionId(req)), await readJson(req)),
);

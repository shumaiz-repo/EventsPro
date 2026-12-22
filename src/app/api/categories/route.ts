import { readJson, requireFunctionId, route } from "@/lib/http";
import { requireAccess } from "@/lib/access";
import { createCategory, listCategories } from "@/lib/services/setup";

// Every approved member sees every category, whoever created it.
export const GET = route(async (req) => ({
  categories: await listCategories(await requireAccess(requireFunctionId(req))),
}));

export const POST = route(async (req) =>
  createCategory(await requireAccess(requireFunctionId(req)), await readJson(req)),
);

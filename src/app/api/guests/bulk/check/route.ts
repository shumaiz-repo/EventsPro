import { readJson, requireFunctionId, route } from "@/lib/http";
import { requireAccess } from "@/lib/access";
import { bulkSchema } from "@/lib/validation";
import { checkBulk } from "@/lib/services/import";

// Checks the rows on the review screen. Saves nothing.
export const POST = route(async (req) => {
  const access = await requireAccess(requireFunctionId(req));
  return checkBulk(access, bulkSchema.parse(await readJson(req)).rows);
});

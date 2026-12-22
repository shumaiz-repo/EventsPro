import { readJson, requireFunctionId, route } from "@/lib/http";
import { requireAccess } from "@/lib/access";
import { bulkSchema } from "@/lib/validation";
import { commitBulk } from "@/lib/services/import";

export const POST = route(async (req) => {
  const access = await requireAccess(requireFunctionId(req));
  const { rows, source } = bulkSchema.parse(await readJson(req));
  return commitBulk(access, rows, source);
});

import { requireFunctionId, route } from "@/lib/http";
import { requireAccess } from "@/lib/access";
import { previewImport } from "@/lib/services/import";
import { readUpload } from "../upload";

export const POST = route(async (req) => {
  const access = await requireAccess(requireFunctionId(req));
  const { rows } = await readUpload(req);
  return previewImport(access, rows);
});

import { requireFunctionId, readJson, route } from "@/lib/http";
import { requireAccess } from "@/lib/access";
import { addCardFile, addCardLink } from "@/lib/services/cards";

export const POST = route(async (req) => {
  const access = await requireAccess(requireFunctionId(req));
  if (req.headers.get("content-type")?.startsWith("application/json")) return addCardLink(access, await readJson(req));
  return addCardFile(access, await req.formData().catch(() => null));
});

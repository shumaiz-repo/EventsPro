import { readJson, requireFunctionId, route } from "@/lib/http";
import { requireAccess } from "@/lib/access";
import { createSelfAddLink } from "@/lib/services/requests";

export const POST = route(async (req) => ({
  link: await createSelfAddLink(await requireAccess(requireFunctionId(req)), await readJson(req)),
}));

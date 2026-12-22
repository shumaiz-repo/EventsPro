import { readJson, requireFunctionId, route } from "@/lib/http";
import { requireAccess } from "@/lib/access";
import { updateArrangement } from "@/lib/services/care";

export const PATCH = route<{ id: string }>(async (req, { id }) => updateArrangement(await requireAccess(requireFunctionId(req)), id, await readJson(req)));

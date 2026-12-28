import { readJson, requireFunctionId, route } from "@/lib/http";
import { requireAccess } from "@/lib/access";
import { setHelperRemoved } from "@/lib/services/helper-invites";

export const PATCH = route<{ id: string }>(async (req, { id }) => setHelperRemoved(await requireAccess(requireFunctionId(req)), id, await readJson(req)));

import { readJson, requireFunctionId, route } from "@/lib/http";
import { requireAccess } from "@/lib/access";
import { updateLocation } from "@/lib/services/setup";

export const PATCH = route<{ id: string }>(async (req, { id }) => ({
  location: await updateLocation(await requireAccess(requireFunctionId(req)), id, await readJson(req)),
}));

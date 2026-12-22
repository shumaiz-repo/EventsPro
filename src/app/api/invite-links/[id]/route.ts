import { readJson, requireFunctionId, route } from "@/lib/http";
import { requireAccess } from "@/lib/access";
import { setInviteRevoked } from "@/lib/services/members";

export const PATCH = route<{ id: string }>(async (req, { id }) => ({
  link: await setInviteRevoked(await requireAccess(requireFunctionId(req)), id, await readJson(req)),
}));

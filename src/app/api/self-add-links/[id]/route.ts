import { readJson, requireFunctionId, route } from "@/lib/http";
import { requireAccess } from "@/lib/access";
import { setSelfAddLinkClosed } from "@/lib/services/requests";

export const PATCH = route<{ id: string }>(async (req, { id }) =>
  setSelfAddLinkClosed(await requireAccess(requireFunctionId(req)), id, await readJson(req)),
);

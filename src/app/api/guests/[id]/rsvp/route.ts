import { readJson, requireFunctionId, route } from "@/lib/http";
import { requireAccess } from "@/lib/access";
import { recordRsvp } from "@/lib/services/rsvp";

export const POST = route<{ id: string }>(async (req, { id }) => recordRsvp(await requireAccess(requireFunctionId(req)), id, await readJson(req)));

import { readJson, requireFunctionId, route } from "@/lib/http";
import { requireAccess } from "@/lib/access";
import { markInvited } from "@/lib/services/invitations";

export const POST = route(async (req) => markInvited(await requireAccess(requireFunctionId(req)), await readJson(req)));

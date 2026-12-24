import { readJson, requireFunctionId, route } from "@/lib/http";
import { requireAccess } from "@/lib/access";
import { inviteQueue } from "@/lib/services/invite-flow";

export const POST = route(async (req) => inviteQueue(await requireAccess(requireFunctionId(req)), await readJson(req)));

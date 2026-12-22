import { readJson, requireFunctionId, route } from "@/lib/http";
import { requireAccess } from "@/lib/access";
import { replyToGuest } from "@/lib/services/invitations";

export const POST = route(async (req) => replyToGuest(await requireAccess(requireFunctionId(req)), await readJson(req)));

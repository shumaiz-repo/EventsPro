import { requireFunctionId, route } from "@/lib/http";
import { requireAccess } from "@/lib/access";
import { markRead } from "@/lib/services/invitations";

export const POST = route(async (req) => markRead(await requireAccess(requireFunctionId(req))));

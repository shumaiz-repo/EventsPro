import { readJson, requireFunctionId, route } from "@/lib/http";
import { requireAccess } from "@/lib/access";
import { markShared } from "@/lib/services/invitations";

export const POST = route(async (req) => markShared(await requireAccess(requireFunctionId(req)), await readJson(req)));

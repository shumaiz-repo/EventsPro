import { requireFunctionId, route } from "@/lib/http";
import { requireAccess } from "@/lib/access";
import { listMembers } from "@/lib/services/members";

export const GET = route(async (req) => listMembers(await requireAccess(requireFunctionId(req))));

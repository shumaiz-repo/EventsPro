import { readJson, requireFunctionId, route } from "@/lib/http";
import { requireAccess } from "@/lib/access";
import { checkIn } from "@/lib/services/checkin";

export const POST = route(async (req) => checkIn(await requireAccess(requireFunctionId(req)), await readJson(req)));

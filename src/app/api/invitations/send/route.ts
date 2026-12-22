import { readJson, requireFunctionId, route } from "@/lib/http";
import { requireAccess } from "@/lib/access";
import { sendFromSender } from "@/lib/services/invitations";

export const maxDuration = 60;

export const POST = route(async (req) => sendFromSender(await requireAccess(requireFunctionId(req)), await readJson(req)));

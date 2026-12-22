import { readJson, requireFunctionId, route } from "@/lib/http";
import { requireAccess } from "@/lib/access";
import { verifyGuests } from "@/lib/services/guests";

export const POST = route(async (req) =>
  verifyGuests(await requireAccess(requireFunctionId(req)), await readJson(req)),
);

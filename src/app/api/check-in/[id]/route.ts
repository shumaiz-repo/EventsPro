import { requireFunctionId, route } from "@/lib/http";
import { requireAccess } from "@/lib/access";
import { undoCheckIn } from "@/lib/services/checkin";

export const DELETE = route<{ id: string }>(async (req, { id }) => undoCheckIn(await requireAccess(requireFunctionId(req)), id));

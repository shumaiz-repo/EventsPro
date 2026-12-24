import { requireFunctionId, route } from "@/lib/http";
import { requireAccess } from "@/lib/access";
import { removeCard } from "@/lib/services/cards";

export const DELETE = route<{ id: string }>(async (req, { id }) => removeCard(await requireAccess(requireFunctionId(req)), id));

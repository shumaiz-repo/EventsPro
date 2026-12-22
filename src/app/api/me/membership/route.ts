import { readJson, requireFunctionId, route } from "@/lib/http";
import { updateMyDisplayName } from "@/lib/services/members";

// Pending members may edit their own display name; blocked members may not.
export const PATCH = route(async (req) => updateMyDisplayName(requireFunctionId(req), await readJson(req)));

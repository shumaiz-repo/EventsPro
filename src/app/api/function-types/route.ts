import { route } from "@/lib/http";
import { requireUser } from "@/lib/session";
import { FUNCTION_TYPES } from "@/lib/presets";

export const GET = route(async () => {
  await requireUser();
  return { types: FUNCTION_TYPES };
});

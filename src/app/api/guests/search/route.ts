import { requireFunctionId, route } from "@/lib/http";
import { requireAccess } from "@/lib/access";
import { searchGuests } from "@/lib/services/guests";

// GET /api/guests/search?functionId=...&q=...&mode=name|phone
// 403 when the caller's flag for that mode is off. Returns minimal cards only.
export const GET = route(async (req) => {
  const access = await requireAccess(requireFunctionId(req));
  const sp = req.nextUrl.searchParams;
  return searchGuests(access, sp.get("q") ?? "", sp.get("mode") ?? "name");
});

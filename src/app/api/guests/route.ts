import { readJson, requireFunctionId, route } from "@/lib/http";
import { requireAccess } from "@/lib/access";
import { createGuest, filtersFrom, listGuests } from "@/lib/services/guests";

// Without canBrowseAllGuests the list holds only the caller's own guests.
export const GET = route(async (req) => {
  const access = await requireAccess(requireFunctionId(req));
  return { guests: await listGuests(access, filtersFrom(req.nextUrl.searchParams)) };
});

// Always checks for a duplicate phone; 409 unless force=true.
export const POST = route(async (req) => {
  const access = await requireAccess(requireFunctionId(req));
  return { guest: await createGuest(access, await readJson(req)) };
});

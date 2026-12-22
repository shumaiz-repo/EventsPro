import { readJson, requireFunctionId, route } from "@/lib/http";
import { requireAccess } from "@/lib/access";
import { createLocation, listLocations } from "@/lib/services/setup";

export const GET = route(async (req) => {
  const access = await requireAccess(requireFunctionId(req));
  const all = req.nextUrl.searchParams.get("includeHidden") === "true" && access.perms.canManageSettings;
  return { locations: await listLocations(access, all) };
});

export const POST = route(async (req) => ({
  location: await createLocation(await requireAccess(requireFunctionId(req)), await readJson(req)),
}));

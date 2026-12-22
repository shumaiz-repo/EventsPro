import { requireFunctionId, route } from "@/lib/http";
import { requireAccess } from "@/lib/access";
import { getReport, reportFiltersFrom } from "@/lib/services/report";

export const GET = route(async (req) => {
  const access = await requireAccess(requireFunctionId(req));
  return getReport(access, reportFiltersFrom(req.nextUrl.searchParams));
});

import { prisma } from "@/lib/db";
import { requireFunctionId, route } from "@/lib/http";
import { requireAccess } from "@/lib/access";
import { assertCanExportCsv } from "@/lib/entitlements";
import { csvResponse, safeFileName } from "@/lib/csv";
import { getReport, reportFiltersFrom, reportToCsv } from "@/lib/services/report";

export const GET = route(async (req) => {
  const access = await requireAccess(requireFunctionId(req));
  const report = await getReport(access, reportFiltersFrom(req.nextUrl.searchParams));
  await assertCanExportCsv(prisma, access.fn.id);
  return csvResponse(reportToCsv(access.fn.name, report), `${safeFileName(access.fn.name)}-report.csv`);
});

import { prisma } from "@/lib/db";
import { requireFunctionId, route } from "@/lib/http";
import { requireAccess, requireManager } from "@/lib/access";
import { assertCanExportCsv } from "@/lib/entitlements";
import { csvResponse, safeFileName, toCsv } from "@/lib/csv";
import { INVITE_LABEL } from "@/lib/invite-status";
import { filtersFrom, listGuests } from "@/lib/services/guests";

export const GET = route(async (req) => {
  const access = await requireAccess(requireFunctionId(req));
  requireManager(access);
  await assertCanExportCsv(prisma, access.fn.id);
  const guests = await listGuests(access, filtersFrom(req.nextUrl.searchParams));
  const csv = toCsv([
    ["Name", "Phone", "WhatsApp", "Category", "Location", "Sub-functions", "Headcount", "Gents", "Ladies", "Kids", "Plan status", "Invitation", "Added by", "Notes", "Created"],
    ...guests.map((g) => [
      g.name,
      g.phone,
      g.whatsapp || g.phone,
      g.category?.name ?? "",
      g.location?.name ?? "",
      g.subFunctions.map((s) => s.name).join("; "),
      g.expectedHeadcount,
      g.gentsCount ?? "",
      g.ladiesCount ?? "",
      g.kidsCount ?? "",
      g.planStatus,
      INVITE_LABEL[g.inviteStatus],
      g.addedBy.displayName,
      g.notes ?? "",
      g.createdAt.slice(0, 10),
    ]),
  ]);
  return csvResponse(csv, `${safeFileName(access.fn.name)}-guests.csv`);
});

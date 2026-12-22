import { requireAccess } from "@/lib/access";
import { requireFunctionId, route } from "@/lib/http";
import { buildBackup, XLSX_TYPE } from "@/lib/services/backup";

export const maxDuration = 60;

/** Everything collected for the event, as one Excel file. */
export const GET = route(async (req) => {
  const file = await buildBackup(await requireAccess(requireFunctionId(req)));
  return new Response(new Uint8Array(file.body), {
    headers: { "Content-Type": XLSX_TYPE, "Content-Disposition": `attachment; filename="${file.filename}"`, "Cache-Control": "no-store" },
  });
});

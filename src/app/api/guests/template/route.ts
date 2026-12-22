import { requireFunctionId, route } from "@/lib/http";
import { requireAccess } from "@/lib/access";
import { buildTemplate } from "@/lib/services/import";

export const GET = route(async (req) => {
  const access = await requireAccess(requireFunctionId(req));
  const format = req.nextUrl.searchParams.get("format") === "csv" ? "csv" : "xlsx";
  const t = await buildTemplate(access, format);
  return new Response(typeof t.body === "string" ? t.body : new Uint8Array(t.body), {
    headers: {
      "Content-Type": t.contentType,
      "Content-Disposition": `attachment; filename="${t.filename}"`,
      "Cache-Control": "no-store",
    },
  });
});

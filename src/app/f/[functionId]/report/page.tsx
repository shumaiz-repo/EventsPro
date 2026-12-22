import Link from "next/link";
import { Download } from "lucide-react";
import { prisma } from "@/lib/db";
import { getEntitlement } from "@/lib/entitlements";
import { approvedPageAccess } from "@/lib/page-access";
import { getReport, reportFiltersFrom } from "@/lib/services/report";
import { listCategories, listLocations } from "@/lib/services/setup";
import { ReportFilters } from "@/components/ReportFilters";
import { PrintButton } from "@/components/PrintButton";
import { Card, PageTitle } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Event report" };

export default async function ReportPage({
  params,
  searchParams,
}: {
  params: Promise<{ functionId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { functionId } = await params;
  const access = await approvedPageAccess(functionId);
  if (!access) return null;
  if (!access.perms.canSeeReport) {
    return <Card className="text-center text-stone-600">Only managers and the Super Admin can see the report.</Card>;
  }
  const sp = await searchParams;
  const filters = reportFiltersFrom(sp);
  const [report, categories, locations, ent] = await Promise.all([
    getReport(access, filters),
    listCategories(access),
    listLocations(access),
    getEntitlement(prisma, functionId),
  ]);
  const qs = new URLSearchParams(Object.entries(sp).filter((e): e is [string, string] => typeof e[1] === "string")).toString();
  const list = (subFunctionId?: string) => {
    const p = new URLSearchParams();
    if (subFunctionId) p.set("subFunctionId", subFunctionId);
    if (report.statuses.length === 1) p.set("planStatus", report.statuses[0]);
    if (filters.categoryId) p.set("categoryId", filters.categoryId);
    if (filters.locationId) p.set("locationId", filters.locationId);
    return `/f/${functionId}?${p.toString()}`;
  };
  const t = report.totals;
  const cell = "p-3 text-right tabular-nums";

  return (
    <div className="space-y-4">
      <PageTitle
        action={
          <div className="no-print flex gap-2">
            {ent.features.has("EXPORT") && (
              <a href={`/api/report/export?functionId=${functionId}&${qs}`} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-stone-300 bg-white px-4 text-sm font-semibold hover:bg-stone-100">
                <Download className="size-4" /> CSV
              </a>
            )}
            <PrintButton />
          </div>
        }
      >
        Event report — {access.fn.name}
      </PageTitle>

      <ReportFilters
        statuses={report.statuses}
        categories={categories.map((c) => ({ id: c.id, name: c.name }))}
        locations={locations.map((l) => ({ id: l.id, name: l.name }))}
      />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {[
          ["Households", t.households],
          ["People", t.total],
          ["Verified people", t.verifiedHeads],
          [`Excluded people (${report.excluded.households} households, not counted)`, report.excluded.heads],
        ].map(([label, value]) => (
          <Card key={label} className="p-3">
            <div className="text-xs text-stone-500">{label}</div>
            <div className="text-2xl font-bold tabular-nums">{value}</div>
          </Card>
        ))}
      </div>

      <Card className="overflow-x-auto p-0">
        <table className="w-full min-w-[720px] text-sm">
          <thead className="bg-stone-50 text-stone-600">
            <tr>
              <th className="p-3 text-left">Sub-function</th>
              <th className={cell}>Households</th>
              <th className={cell}>Total</th>
              <th className={cell}>Gents</th>
              <th className={cell}>Ladies</th>
              <th className={cell}>Kids</th>
              <th className={cell}>Not specified</th>
              <th className={cell}>Verified</th>
              <th className={`${cell} bg-brand-50 text-brand-800`}>Plates</th>
            </tr>
          </thead>
          <tbody>
            {report.subFunctions.map((s) => (
              <tr key={s.id} className="border-t border-stone-100">
                <td className="p-3 font-medium">
                  <Link href={list(s.id)} className="hover:underline">{s.name}{s.isMain && " ★"}</Link>
                </td>
                <td className={cell}><Link href={list(s.id)} className="hover:underline">{s.households}</Link></td>
                <td className={`${cell} font-semibold`}>{s.total}</td>
                <td className={cell}>{s.gents}</td>
                <td className={cell}>{s.ladies}</td>
                <td className={cell}>{s.kids}</td>
                <td className={`${cell} text-stone-500`}>{s.notSpecified}</td>
                <td className={cell}>{s.verifiedHeads}</td>
                <td className={`${cell} bg-brand-50 font-semibold text-brand-800`} title={`${s.plates} before buffer`}>{s.platesWithBuffer}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="border-t border-stone-100 p-3 text-xs text-stone-500">
          Plates = gents + ladies + not specified + kids × {report.settings.kidPlateFactor}, plus a {report.settings.foodBufferPct}% buffer. Kids means under {report.settings.kidsAgeLimit}. A guest is counted only in the sub-functions they are invited to. Change these in Settings → Function.
        </p>
      </Card>

      <div className="grid gap-4 md:grid-cols-3">
        {([["By category", report.byCategory], ["By location", report.byLocation], ["By who added", report.byAddedBy]] as const).map(([title, rows]) => (
          <Card key={title} className="p-0">
            <h2 className="border-b border-stone-100 p-3 font-semibold">{title}</h2>
            <table className="w-full text-sm">
              <thead className="text-stone-500">
                <tr><th className="p-2 text-left font-normal">Name</th><th className="p-2 text-right font-normal">Households</th><th className="p-2 text-right font-normal">People</th></tr>
              </thead>
              <tbody>
                {rows.map((b) => (
                  <tr key={b.label} className="border-t border-stone-100">
                    <td className="p-2">{b.label}</td>
                    <td className="p-2 text-right tabular-nums">{b.households}</td>
                    <td className="p-2 text-right font-medium tabular-nums">{b.heads}</td>
                  </tr>
                ))}
                {rows.length === 0 && <tr><td colSpan={3} className="p-3 text-center text-stone-500">No guests</td></tr>}
              </tbody>
            </table>
          </Card>
        ))}
      </div>
    </div>
  );
}

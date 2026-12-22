import type { PlanStatus, Prisma } from "@prisma/client";
import { prisma } from "../db";
import { errors } from "../http";
import type { Access } from "../access";
import { toCsv } from "../csv";
import { PLAN_STATUSES } from "../validation";

export interface ReportFilters {
  planStatuses?: PlanStatus[];
  categoryId?: string;
  locationId?: string;
}

export function reportFiltersFrom(sp: URLSearchParams | Record<string, string | string[] | undefined>): ReportFilters {
  const get = (k: string) => {
    const v = sp instanceof URLSearchParams ? sp.get(k) : sp[k];
    return (Array.isArray(v) ? v[0] : v)?.trim() || undefined;
  };
  const statuses = (get("statuses") ?? "")
    .split(",")
    .filter((s): s is PlanStatus => PLAN_STATUSES.includes(s as PlanStatus));
  return { planStatuses: statuses.length ? statuses : undefined, categoryId: get("categoryId"), locationId: get("locationId") };
}

interface Heads {
  gents: number;
  ladies: number;
  kids: number;
  notSpecified: number;
  total: number;
}

/** A household's heads split into Gents / Ladies / Kids, with the rest Not specified. */
export function splitHeads(g: {
  expectedHeadcount: number;
  gentsCount: number | null;
  ladiesCount: number | null;
  kidsCount: number | null;
}): Heads {
  const gents = g.gentsCount ?? 0;
  const ladies = g.ladiesCount ?? 0;
  const kids = g.kidsCount ?? 0;
  const known = gents + ladies + kids;
  return { gents, ladies, kids, notSpecified: Math.max(0, g.expectedHeadcount - known), total: g.expectedHeadcount };
}

/** plates = adults + kids x kid factor + not-specified heads; then the buffer on top. */
export function estimatePlates(h: Omit<Heads, "total">, kidPlateFactor: number, bufferPct: number) {
  const plates = h.gents + h.ladies + h.notSpecified + h.kids * kidPlateFactor;
  return {
    plates: Math.round(plates * 10) / 10,
    platesWithBuffer: Math.ceil(plates * (1 + bufferPct / 100) - 1e-9),
  };
}

type Bucket = { label: string; households: number; heads: number };

function addTo(map: Map<string, Bucket>, label: string, heads: number) {
  const b = map.get(label) ?? { label, households: 0, heads: 0 };
  b.households += 1;
  b.heads += heads;
  map.set(label, b);
}

const sortBuckets = (m: Map<string, Bucket>) => [...m.values()].sort((a, b) => b.heads - a.heads);

export async function getReport(access: Access, filters: ReportFilters = {}) {
  if (!access.perms.canSeeReport) throw errors.forbidden("Only managers and the Super Admin can see the report.");
  const fn = access.fn;
  const statuses: PlanStatus[] = filters.planStatuses?.length ? filters.planStatuses : ["DRAFT", "VERIFIED"];
  const where: Prisma.GuestWhereInput = {
    functionId: fn.id,
    deletedAt: null,
    planStatus: { in: statuses },
    ...(filters.categoryId ? { categoryId: filters.categoryId === "none" ? null : filters.categoryId } : {}),
    ...(filters.locationId ? { locationId: filters.locationId === "none" ? null : filters.locationId } : {}),
  };

  const [subFunctions, guests, excluded] = await Promise.all([
    prisma.subFunction.findMany({ where: { functionId: fn.id }, orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] }),
    prisma.guest.findMany({
      where,
      select: {
        expectedHeadcount: true,
        gentsCount: true,
        ladiesCount: true,
        kidsCount: true,
        planStatus: true,
        category: { select: { name: true } },
        location: { select: { name: true } },
        addedBy: { select: { displayName: true } },
        subFunctions: { select: { subFunctionId: true } },
      },
    }),
    prisma.guest.aggregate({
      where: { functionId: fn.id, deletedAt: null, planStatus: "EXCLUDED" },
      _count: true,
      _sum: { expectedHeadcount: true },
    }),
  ]);

  const rows = new Map(
    subFunctions.map((s) => [
      s.id,
      { id: s.id, name: s.name, isMain: s.isMain, households: 0, total: 0, gents: 0, ladies: 0, kids: 0, notSpecified: 0, verifiedHeads: 0, draftHeads: 0 },
    ]),
  );
  const totals = { households: 0, total: 0, gents: 0, ladies: 0, kids: 0, notSpecified: 0, verifiedHeads: 0, draftHeads: 0 };
  const byCategory = new Map<string, Bucket>();
  const byLocation = new Map<string, Bucket>();
  const byAddedBy = new Map<string, Bucket>();

  for (const g of guests) {
    const h = splitHeads(g);
    // A guest counts only in the sub-functions they are invited to.
    for (const { subFunctionId } of g.subFunctions) {
      const r = rows.get(subFunctionId);
      if (!r) continue;
      r.households += 1;
      r.total += h.total;
      r.gents += h.gents;
      r.ladies += h.ladies;
      r.kids += h.kids;
      r.notSpecified += h.notSpecified;
      if (g.planStatus === "VERIFIED") r.verifiedHeads += h.total;
      if (g.planStatus === "DRAFT") r.draftHeads += h.total;
    }
    totals.households += 1;
    totals.total += h.total;
    totals.gents += h.gents;
    totals.ladies += h.ladies;
    totals.kids += h.kids;
    totals.notSpecified += h.notSpecified;
    if (g.planStatus === "VERIFIED") totals.verifiedHeads += h.total;
    if (g.planStatus === "DRAFT") totals.draftHeads += h.total;
    addTo(byCategory, g.category?.name ?? "No category", h.total);
    addTo(byLocation, g.location?.name ?? "No location", h.total);
    addTo(byAddedBy, g.addedBy.displayName, h.total);
  }

  return {
    settings: { kidPlateFactor: fn.kidPlateFactor, foodBufferPct: fn.foodBufferPct, kidsAgeLimit: fn.kidsAgeLimit },
    statuses,
    subFunctions: [...rows.values()].map((r) => ({ ...r, ...estimatePlates(r, fn.kidPlateFactor, fn.foodBufferPct) })),
    totals,
    excluded: { households: excluded._count, heads: excluded._sum.expectedHeadcount ?? 0 },
    byCategory: sortBuckets(byCategory),
    byLocation: sortBuckets(byLocation),
    byAddedBy: sortBuckets(byAddedBy),
  };
}
export type Report = Awaited<ReturnType<typeof getReport>>;

export function reportToCsv(fnName: string, r: Report): string {
  const rows: unknown[][] = [
    [`${fnName} — Event report`],
    [`Plan status: ${r.statuses.join(" + ")}`, `Kid plate factor: ${r.settings.kidPlateFactor}`, `Buffer: ${r.settings.foodBufferPct}%`],
    [],
    ["Sub-function", "Households", "Total heads", "Gents", "Ladies", "Kids", "Not specified", "Verified heads", "Draft heads", "Plates", "Plates with buffer"],
    ...r.subFunctions.map((s) => [s.name, s.households, s.total, s.gents, s.ladies, s.kids, s.notSpecified, s.verifiedHeads, s.draftHeads, s.plates, s.platesWithBuffer]),
    [],
    ["Excluded (not counted)", r.excluded.households, r.excluded.heads],
  ];
  for (const [title, list] of [["Category", r.byCategory], ["Location", r.byLocation], ["Added by", r.byAddedBy]] as const) {
    rows.push([], [title, "Households", "Heads"], ...list.map((b) => [b.label, b.households, b.heads]));
  }
  return toCsv(rows);
}

"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Card, Chip, cn, inputCls } from "./ui";

type Opt = { id: string; name: string };
const ALL = ["VERIFIED", "DRAFT", "EXCLUDED"] as const;
const LABEL = { VERIFIED: "Verified", DRAFT: "Draft", EXCLUDED: "Excluded" };

export function ReportFilters({ statuses, categories, locations }: { statuses: string[]; categories: Opt[]; locations: Opt[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const set = (key: string, value: string | undefined) => {
    const next = new URLSearchParams(sp.toString());
    if (value) next.set(key, value);
    else next.delete(key);
    router.replace(`${pathname}?${next.toString()}`, { scroll: false });
  };
  const toggleStatus = (s: string) => {
    const next = statuses.includes(s) ? statuses.filter((x) => x !== s) : [...statuses, s];
    if (next.length) set("statuses", next.join(","));
  };

  return (
    <Card className="no-print flex flex-col gap-3 p-3 md:flex-row md:items-center">
      <div className="flex flex-wrap gap-2">
        {ALL.map((s) => (
          <Chip key={s} selected={statuses.includes(s)} onClick={() => toggleStatus(s)}>
            {LABEL[s]}
          </Chip>
        ))}
      </div>
      <select aria-label="Category" className={cn(inputCls, "md:w-56")} value={sp.get("categoryId") ?? ""} onChange={(e) => set("categoryId", e.target.value || undefined)}>
        <option value="">All categories</option>
        {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
      </select>
      <select aria-label="Location" className={cn(inputCls, "md:w-48")} value={sp.get("locationId") ?? ""} onChange={(e) => set("locationId", e.target.value || undefined)}>
        <option value="">All locations</option>
        {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
      </select>
    </Card>
  );
}

"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Copy, Download, Search, Upload, UserPlus, Users } from "lucide-react";
import { CAN_UNDO, isInvited } from "@/lib/invite-status";
import type { Perms } from "@/lib/access";
import type { GuestDto, GuestFilters, MinimalCard } from "@/lib/services/guests";
import { api, ApiFailure } from "./api";
import { MarkInvitedSelect } from "./InvitedCard";
import { RsvpBadge } from "./InviteList";
import { Badge, Button, Card, Chip, LinkButton, PlanBadge, cn, inputCls } from "./ui";

type Opt = { id: string; name: string };

function breakdown(g: GuestDto) {
  if (g.gentsCount === null && g.ladiesCount === null && g.kidsCount === null) return null;
  return [g.gentsCount ? `${g.gentsCount} gents` : null, g.ladiesCount ? `${g.ladiesCount} ladies` : null, g.kidsCount ? `${g.kidsCount} kids` : null]
    .filter(Boolean)
    .join(" · ");
}

export function GuestListView({
  functionId,
  guests,
  filters,
  subFunctions,
  categories,
  locations,
  members,
  waiting,
  perms,
  canExport,
}: {
  functionId: string;
  guests: GuestDto[];
  filters: GuestFilters;
  subFunctions: Opt[];
  categories: Opt[];
  locations: Opt[];
  members: { id: string; displayName: string }[];
  /** Families that filled in the "add yourself" form and need approving. */
  waiting: number;
  perms: Perms;
  canExport: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const [q, setQ] = useState(filters.q ?? "");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const setFilter = (key: string, value: string | undefined) => {
    const next = new URLSearchParams(sp.toString());
    if (value) next.set(key, value);
    else next.delete(key);
    router.replace(`${pathname}?${next.toString()}`, { scroll: false });
  };

  useEffect(() => {
    const t = setTimeout(() => {
      if ((filters.q ?? "") !== q) setFilter("q", q || undefined);
    }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  const totals = useMemo(() => ({
    households: guests.length,
    heads: guests.reduce((s, g) => s + g.expectedHeadcount, 0),
    verified: guests.filter((g) => g.planStatus === "VERIFIED").length,
    draft: guests.filter((g) => g.planStatus === "DRAFT").length,
  }), [guests]);
  const toggle = (id: string) => setSelected((s) => {
    const n = new Set(s);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    return n;
  });

  const bulk = async (path: string, body: object, done: (n: number) => string) => {
    setBusy(true);
    setMsg(null);
    try {
      const r = await api<{ updated: number }>(`${path}?functionId=${functionId}`, { body: { guestIds: [...selected], ...body } });
      setMsg(done(r.updated));
      setSelected(new Set());
      router.refresh();
    } catch (e) {
      setMsg(e instanceof ApiFailure ? e.message : "Could not update.");
    } finally {
      setBusy(false);
    }
  };

  const setPlan = (planStatus: string) => bulk("/api/guests/verify", { planStatus }, (n) => `${n} updated.`);
  const setInvited = (invited: boolean, via?: string) => {
    const asked = selected.size;
    const rest = (n: number) => (n === asked ? "" : invited ? ` ${asked - n} were already invited or are taken off the list.` : ` ${asked - n} were not marked by hand, so nothing changed for them.`);
    return bulk("/api/invitations/mark", { invited, via }, (n) => `${n} ${invited ? "marked as invited" : "set back to not invited"}.${rest(n)}`);
  };

  const exportHref = `/api/guests/export?functionId=${functionId}&${new URLSearchParams(Object.entries(filters).filter(([, v]) => v) as [string, string][]).toString()}`;
  const hasFilters = !!(filters.subFunctionId || filters.categoryId || filters.locationId || filters.planStatus || filters.addedBy || filters.show || filters.q);
  const selectCls = cn(inputCls, "py-2 text-sm md:text-base");

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{perms.canBrowseAll ? "All guests" : "My guests"}</h1>
          {hasFilters && <p className="text-sm text-stone-500">Showing guests that match your filters</p>}
        </div>
        <div className="flex gap-2">
          <LinkButton href={`/f/${functionId}/import`} variant="secondary" className="hidden sm:inline-flex">
            <Upload className="size-4" /> Import
          </LinkButton>
          {canExport && (
            <a href={exportHref} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-stone-300 bg-white px-4 text-sm font-semibold hover:bg-stone-100">
              <Download className="size-4" /> CSV
            </a>
          )}
          <LinkButton href={`/f/${functionId}/add`}>
            <UserPlus className="size-4" /> Add guest
          </LinkButton>
        </div>
      </div>

      <dl className="grid grid-cols-4 divide-x divide-stone-200 rounded-2xl border border-stone-200 bg-white py-3 shadow-sm">
        {([["Households", totals.households], ["People", totals.heads], ["Verified", totals.verified], ["Draft", totals.draft]] as const).map(([label, value]) => (
          <div key={label} className="flex flex-col-reverse px-3 sm:px-5">
            <dt className="text-xs text-stone-500 sm:text-sm">{label}</dt>
            <dd className="text-2xl font-bold tabular-nums tracking-tight">{value}</dd>
          </div>
        ))}
      </dl>

      {waiting > 0 && (
        <Link href={`/f/${functionId}/add/requests`} className="flex min-h-12 items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-2 text-sm font-semibold text-amber-900">
          <span>{waiting === 1 ? "1 family is" : `${waiting} families are`} waiting to be added</span>
          <span className="underline">Review</span>
        </Link>
      )}

      {(perms.canSearchName || perms.canSearchPhone) && !perms.canBrowseAll && <FindExisting functionId={functionId} perms={perms} />}

      <Card className="no-print space-y-3 p-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 text-stone-400" />
          <input className={cn(inputCls, "pl-10")} placeholder={perms.canBrowseAll ? "Filter by name or phone" : "Filter my guests"} value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <div className="grid grid-cols-2 gap-2 md:grid-cols-3 lg:grid-cols-6">
          <select aria-label="Sub-function" className={selectCls} value={filters.subFunctionId ?? ""} onChange={(e) => setFilter("subFunctionId", e.target.value)}>
            <option value="">All sub-functions</option>
            {subFunctions.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <select aria-label="Category" className={selectCls} value={filters.categoryId ?? ""} onChange={(e) => setFilter("categoryId", e.target.value)}>
            <option value="">All categories</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            <option value="none">No category</option>
          </select>
          <select aria-label="Location" className={selectCls} value={filters.locationId ?? ""} onChange={(e) => setFilter("locationId", e.target.value)}>
            <option value="">All locations</option>
            {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
          <select aria-label="Status" className={selectCls} value={filters.planStatus ?? ""} onChange={(e) => setFilter("planStatus", e.target.value)}>
            <option value="">Any status</option>
            <option value="DRAFT">Draft</option>
            <option value="VERIFIED">Verified</option>
            <option value="EXCLUDED">Excluded</option>
          </select>
          <select aria-label="Invited or number" className={selectCls} value={filters.show ?? ""} onChange={(e) => setFilter("show", e.target.value)}>
            <option value="">Invited or not</option>
            <option value="NOT_INVITED">Not invited yet</option>
            <option value="INVITED">Invited</option>
            <option value="NO_NUMBER">No phone number</option>
          </select>
          {perms.canBrowseAll ? (
            <select aria-label="Added by" className={selectCls} value={filters.addedBy ?? ""} onChange={(e) => setFilter("addedBy", e.target.value)}>
              <option value="">Added by anyone</option>
              {members.map((m) => <option key={m.id} value={m.id}>{m.displayName}</option>)}
            </select>
          ) : (
            <select aria-label="Sort" className={selectCls} value={filters.sort ?? "name"} onChange={(e) => setFilter("sort", e.target.value === "name" ? undefined : e.target.value)}>
              <option value="name">Sort by name</option>
              <option value="newest">Newest first</option>
            </select>
          )}
        </div>
      </Card>

      {selected.size > 0 && (
        <div className="no-print sticky top-16 z-20 rounded-xl bg-stone-900 p-2 text-sm text-white">
          <div className="flex min-h-9 items-center justify-between px-2">
            <span>{selected.size} selected</span>
            <button className="min-h-9 px-1 underline" onClick={() => setSelected(new Set())}>Clear</button>
          </div>
          <div className="flex gap-2 overflow-x-auto pb-1 [&>button]:shrink-0">
          <MarkInvitedSelect disabled={busy} onPick={(via) => void setInvited(true, via)} />
          {guests.some((g) => selected.has(g.id) && CAN_UNDO.includes(g.inviteStatus)) && <Button variant="secondary" disabled={busy} onClick={() => setInvited(false)}>Undo invited</Button>}
          {perms.canVerify && (
            <>
              <Button variant="secondary" disabled={busy} onClick={() => setPlan("VERIFIED")}>Mark verified</Button>
              <Button variant="secondary" disabled={busy} onClick={() => setPlan("DRAFT")}>Draft</Button>
              <Button variant="secondary" disabled={busy} onClick={() => setPlan("EXCLUDED")}>Exclude</Button>
            </>
          )}
          </div>
        </div>
      )}
      {msg && <p role="status" className="text-sm text-stone-600">{msg}</p>}

      {guests.length === 0 ? (
        <Card className="py-10 text-center text-stone-500">
          <Users className="mx-auto mb-2 size-8" />
          {hasFilters ? "No guests match these filters." : "No guests yet. Add the first one, or import a list."}
        </Card>
      ) : (
        <>
          {/* Mobile: cards */}
          <ul className="space-y-2 md:hidden">
            {guests.map((g) => (
              <li key={g.id}>
                <Card className="flex gap-3 p-3">
                  <input type="checkbox" aria-label={`Select ${g.name}`} className="mt-1 size-5 shrink-0" checked={selected.has(g.id)} onChange={() => toggle(g.id)} />
                  <Link href={`/f/${functionId}/guests/${g.id}`} className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-semibold">{g.name}</span>
                      <span className="flex shrink-0 gap-1"><RsvpBadge status={g.rsvpStatus} /><PlanBadge status={g.planStatus} /></span>
                    </div>
                    <div className="mt-0.5 text-sm text-stone-600">
                      <Users className="mr-1 inline size-4" />
                      {g.expectedHeadcount} {breakdown(g) && <span className="text-stone-500">({breakdown(g)})</span>}
                      {[g.category?.name, g.location?.name].filter(Boolean).length > 0 && <> · {[g.category?.name, g.location?.name].filter(Boolean).join(" · ")}</>}
                    </div>
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {g.subFunctions.map((s) => <Badge key={s.id} tone="blue">{s.name}</Badge>)}
                      {g.possibleDuplicateOfId && <Badge tone="amber"><Copy className="size-3" /> Possible duplicate</Badge>}
                      {isInvited(g.inviteStatus) && <Badge tone="green">Invited</Badge>}
                      {!g.whatsappE164 && <Badge>No number</Badge>}
                    </div>
                    {perms.canBrowseAll && <div className="mt-1 text-xs text-stone-500">Added by {g.addedBy.displayName}</div>}
                  </Link>
                </Card>
              </li>
            ))}
          </ul>

          {/* Desktop: table */}
          <div className="hidden overflow-x-auto rounded-2xl border border-stone-200 bg-white shadow-sm md:block">
            <table className="w-full text-sm">
              <thead className="bg-stone-50 text-left text-stone-600">
                <tr>
                  <th className="w-10 p-3">
                    <input type="checkbox" aria-label="Select all" className="size-4" checked={selected.size === guests.length} onChange={(e) => setSelected(e.target.checked ? new Set(guests.map((g) => g.id)) : new Set())} />
                  </th>
                  <th className="p-3">Name</th>
                  <th className="p-3">Phone</th>
                  <th className="p-3">Category</th>
                  <th className="p-3">Location</th>
                  <th className="p-3">Invited to</th>
                  <th className="p-3 text-right">People</th>
                  <th className="p-3">Status</th>
                  {perms.canBrowseAll && <th className="p-3">Added by</th>}
                </tr>
              </thead>
              <tbody>
                {guests.map((g) => (
                  <tr key={g.id} className="border-t border-stone-100 hover:bg-stone-50">
                    <td className="p-3">
                      <input type="checkbox" aria-label={`Select ${g.name}`} className="size-4" checked={selected.has(g.id)} onChange={() => toggle(g.id)} />
                    </td>
                    <td className="p-3 font-medium">
                      <Link className="hover:underline" href={`/f/${functionId}/guests/${g.id}`}>{g.name}</Link>
                      {g.possibleDuplicateOfId && <Badge tone="amber" className="ml-2">Possible duplicate</Badge>}
                    </td>
                    <td className="whitespace-nowrap p-3 text-stone-600">{g.phone || (!g.whatsapp && "No number")}{g.whatsapp && <span className="block text-xs">WhatsApp {g.whatsapp}</span>}</td>
                    <td className="p-3">{g.category?.name ?? "—"}</td>
                    <td className="p-3">{g.location?.name ?? "—"}</td>
                    <td className="p-3 text-stone-600">{g.subFunctions.map((s) => s.name).join(", ")}</td>
                    <td className="p-3 text-right" title={breakdown(g) ?? undefined}>{g.expectedHeadcount}</td>
                    <td className="p-3"><span className="flex gap-1"><PlanBadge status={g.planStatus} />{isInvited(g.inviteStatus) && <Badge tone="green">Invited</Badge>}<RsvpBadge status={g.rsvpStatus} /></span></td>
                    {perms.canBrowseAll && <td className="p-3 text-stone-600">{g.addedBy.displayName}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

/** Privacy-aware search across the whole function; returns minimal cards only. */
function FindExisting({ functionId, perms }: { functionId: string; perms: Perms }) {
  const modes = [perms.canSearchName && "name", perms.canSearchPhone && "phone"].filter(Boolean) as ("name" | "phone")[];
  const [mode, setMode] = useState(modes[0]);
  const [q, setQ] = useState("");
  const [results, setResults] = useState<MinimalCard[] | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (q.trim().length < 2) {
      setResults(null);
      return;
    }
    const t = setTimeout(async () => {
      try {
        const r = await api<{ results: MinimalCard[] }>(`/api/guests/search?functionId=${functionId}&mode=${mode}&q=${encodeURIComponent(q)}`);
        setResults(r.results);
        setErr(null);
      } catch (e) {
        setErr(e instanceof ApiFailure ? e.message : "Search failed.");
      }
    }, 300);
    return () => clearTimeout(t);
  }, [q, mode, functionId]);

  return (
    <Card className="space-y-2 p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-semibold">Check if someone is already invited</span>
        <div className="flex gap-1">
          {modes.map((m) => (
            <Chip key={m} selected={m === mode} onClick={() => setMode(m)}>
              {m === "name" ? "Name" : "Phone"}
            </Chip>
          ))}
        </div>
      </div>
      <input className={inputCls} inputMode={mode === "phone" ? "tel" : "text"} placeholder={mode === "phone" ? "At least 6 digits" : "Type a name"} value={q} onChange={(e) => setQ(e.target.value)} />
      {err && <p className="text-sm text-red-700">{err}</p>}
      {results && (results.length === 0 ? (
        <p className="text-sm text-stone-500">No one found.</p>
      ) : (
        <ul className="divide-y divide-stone-100 text-sm">
          {results.map((r) => (
            <li key={r.id} className="py-2">
              <span className="font-medium">{r.name}</span>
              <span className="text-stone-500"> · {[r.category, r.location].filter(Boolean).join(", ") || "—"}</span>
              <div className="text-xs text-stone-500">
                {r.subFunctions.join(", ")} · added by {r.addedByDisplayName}
              </div>
            </li>
          ))}
        </ul>
      ))}
    </Card>
  );
}

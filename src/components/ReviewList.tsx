"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronUp, Trash2, Users } from "lucide-react";
import { duplicateMessage } from "@/lib/duplicates";
import type { ParsedContact } from "@/lib/contacts";
import type { PreviewRow } from "@/lib/services/import";
import { api, ApiFailure, useAction } from "./api";
import { SaveError } from "./Feedback";
import { PhoneField, PhoneInput } from "./PhoneInput";
import { Badge, Button, Card, Chip, Field, cn, inputCls } from "./ui";

export type Opt = { id: string; name: string };
export type SubOpt = Opt & { isMain: boolean };

/** The lists every quick-add screen needs from the server. */
export interface EventLists {
  functionId: string;
  kidsAgeLimit: number;
  defaultCountryCode: string;
  subFunctions: SubOpt[];
  categories: Opt[];
  locations: Opt[];
}

export interface ReviewRow {
  key: string;
  include: boolean;
  name: string;
  phone: string;
  /** Only when it is not the calling number. */
  whatsapp: string;
  /** Every number the contact has, so another one can be chosen. */
  phones: string[];
  headcount: string;
  gents: string;
  ladies: string;
  kids: string;
  category: string;
  location: string;
  subIds: string[];
  notes: string;
  addAnyway: boolean;
  requestIds: string[];
}

export type Source = "CONTACTS" | "CONTACTS_FILE" | "PASTE" | "REQUESTS" | "ASSISTANT";

let nextKey = 0;
export function newRow(lists: EventLists, r: Partial<ReviewRow> = {}): ReviewRow {
  const main = lists.subFunctions.find((s) => s.isMain) ?? lists.subFunctions[0];
  return {
    key: `r${++nextKey}`,
    include: true,
    name: "",
    phone: "",
    whatsapp: "",
    phones: [],
    headcount: "",
    gents: "",
    ladies: "",
    kids: "",
    category: "",
    location: "",
    subIds: main ? [main.id] : [],
    notes: "",
    addAnyway: false,
    requestIds: [],
    ...r,
  };
}

export function rowFromContact(lists: EventLists, c: ParsedContact): ReviewRow {
  const n = (v: number | null) => (v === null ? "" : String(v));
  return newRow(lists, {
    name: c.name,
    phone: c.phones[0] ?? "",
    phones: c.phones,
    headcount: n(c.headcount),
    gents: n(c.gents),
    ladies: n(c.ladies),
    kids: n(c.kids),
  });
}

const hasBreakdown = (r: ReviewRow) => [r.gents, r.ladies, r.kids].some((v) => v !== "");
const breakdownTotal = (r: ReviewRow) => [r.gents, r.ladies, r.kids].reduce((s, v) => s + (Number(v) || 0), 0);
const people = (r: ReviewRow) => (hasBreakdown(r) ? breakdownTotal(r) : Number(r.headcount) || 1);

/** Folds a row into the one above it: same household, people added up. */
function joinRows(a: ReviewRow, b: ReviewRow): ReviewRow {
  const both = hasBreakdown(a) && hasBreakdown(b);
  const add = (x: string, y: string) => String((Number(x) || 0) + (Number(y) || 0));
  return {
    ...a,
    phone: a.phone || b.phone,
    whatsapp: a.whatsapp || (a.phone ? "" : b.whatsapp),
    phones: [...new Set([...a.phones, ...b.phones])],
    headcount: String(people(a) + people(b)),
    gents: both ? add(a.gents, b.gents) : "",
    ladies: both ? add(a.ladies, b.ladies) : "",
    kids: both ? add(a.kids, b.kids) : "",
    notes: [a.notes, `With ${[b.name, b.phone].filter(Boolean).join(" ")}`, b.notes].filter(Boolean).join(". ").slice(0, 500),
    requestIds: [...a.requestIds, ...b.requestIds],
  };
}

const payload = (r: ReviewRow) => ({
  name: r.name,
  phone: r.phone,
  whatsapp: r.whatsapp,
  category: r.category,
  location: r.location,
  subFunctionIds: r.subIds,
  headcount: hasBreakdown(r) ? null : r.headcount,
  gents: r.gents,
  ladies: r.ladies,
  kids: r.kids,
  notes: r.notes,
  addAnyway: r.addAnyway,
  requestIds: r.requestIds,
});

const MIXED = "__mixed";

export function ReviewList({
  lists,
  rows,
  setRows,
  source,
  removeLabel = "Remove from this list",
  onRemove,
  onSaved,
}: {
  lists: EventLists;
  rows: ReviewRow[];
  setRows: (update: (rows: ReviewRow[]) => ReviewRow[]) => void;
  source: Source;
  removeLabel?: string;
  /** Extra work when a row is thrown away. Resolves to false to keep it. */
  onRemove?: (row: ReviewRow) => Promise<boolean>;
  onSaved?: (added: number) => void;
}) {
  const router = useRouter();
  const [checks, setChecks] = useState<Map<string, PreviewRow>>(new Map());
  const [checking, setChecking] = useState(false);
  const [checkError, setCheckError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const { pending, error, setError, run, retry } = useAction();
  const seq = useRef(0);

  const included = useMemo(() => rows.filter((r) => r.include), [rows]);
  const update = (key: string, patch: Partial<ReviewRow>) => setRows((all) => all.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const updateAll = (fn: (r: ReviewRow) => Partial<ReviewRow>) => setRows((all) => all.map((r) => (r.include ? { ...r, ...fn(r) } : r)));

  // Every change is checked by the server shortly after typing stops.
  const signature = JSON.stringify(included.map((r) => [r.key, payload(r)]));
  useEffect(() => {
    const mine = ++seq.current;
    if (!included.length) {
      setChecks(new Map());
      setChecking(false);
      return;
    }
    setChecking(true);
    const t = setTimeout(async () => {
      try {
        const res = await api<{ rows: PreviewRow[] }>(`/api/guests/bulk/check?functionId=${lists.functionId}`, { body: { rows: included.map(payload), source } });
        if (mine !== seq.current) return;
        setChecks(new Map(included.map((r, i) => [r.key, res.rows[i]])));
        setCheckError(null);
      } catch (e) {
        if (mine === seq.current) setCheckError(e instanceof ApiFailure ? e.message : "Could not check the list.");
      } finally {
        if (mine === seq.current) setChecking(false);
      }
    }, 400);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature]);

  const ready = included.filter((r) => {
    const s = checks.get(r.key)?.status;
    return s === "READY" || (s === "DUPLICATE" && r.addAnyway);
  });
  const needsWork = included.filter((r) => checks.has(r.key) && !ready.includes(r)).length;

  const save = () =>
    run(async () => {
      const sent = included;
      const res = await api<{ added: number; addedRows: number[] }>(`/api/guests/bulk/commit?functionId=${lists.functionId}`, { body: { rows: sent.map(payload), source } });
      const saved = new Set(res.addedRows.map((n) => sent[n - 2].key));
      setRows((all) => all.filter((r) => !saved.has(r.key)));
      onSaved?.(res.added);
      router.refresh();
    });

  const remove = (r: ReviewRow) =>
    run(async () => {
      if (onRemove && !(await onRemove(r))) return;
      setRows((all) => all.filter((x) => x.key !== r.key));
    });

  const common = (pick: (r: ReviewRow) => string) => {
    const first = included[0] ? pick(included[0]) : "";
    return included.every((r) => pick(r) === first) ? first : MIXED;
  };
  const allHave = (id: string) => included.length > 0 && included.every((r) => r.subIds.includes(id));
  const toggleSub = (r: ReviewRow, id: string) => (r.subIds.includes(id) ? r.subIds.filter((x) => x !== id) : [...r.subIds, id]);

  if (!rows.length) return null;

  const listSelect = (label: string, value: string, options: Opt[], onChange: (v: string) => void) => (
    <Field label={label}>
      <select className={inputCls} value={value} onChange={(e) => onChange(e.target.value)}>
        {value === MIXED && <option value={MIXED} disabled>Different for each</option>}
        <option value="">Not set</option>
        {options.map((o) => <option key={o.id} value={o.name}>{o.name}</option>)}
      </select>
    </Field>
  );

  return (
    <div className="space-y-3">
      <SaveError error={error} onRetry={retry} onDismiss={() => setError(null)} />
      <Card className="space-y-3">
        <h2 className="font-semibold">For everyone ticked</h2>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Invited to">
          {lists.subFunctions.map((s) => {
            const on = allHave(s.id);
            return (
              <Chip key={s.id} selected={on} onClick={() => updateAll((r) => ({ subIds: on ? r.subIds.filter((x) => x !== s.id) : [...new Set([...r.subIds, s.id])] }))}>
                {s.name}{s.isMain && " ★"}
              </Chip>
            );
          })}
        </div>
        <div className="grid grid-cols-2 gap-3">
          {listSelect("Category", common((r) => r.category), lists.categories, (v) => updateAll(() => ({ category: v })))}
          {listSelect("Location", common((r) => r.location), lists.locations, (v) => updateAll(() => ({ location: v })))}
        </div>
      </Card>

      <div className="flex items-center justify-between gap-3 px-1 text-sm">
        <label className="flex min-h-10 items-center gap-2 font-medium">
          <input type="checkbox" className="size-5" checked={included.length === rows.length} onChange={(e) => { const on = e.target.checked; setRows((all) => all.map((r) => ({ ...r, include: on }))); }} />
          {included.length} of {rows.length} ticked
        </label>
        <span className="text-stone-500" aria-live="polite">{checking ? "Checking…" : needsWork ? `${needsWork} need attention` : ""}</span>
      </div>
      {checkError && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{checkError}</p>}

      <ul className="space-y-2">
        {rows.map((r, i) => {
          const c = r.include ? checks.get(r.key) : undefined;
          const expanded = open === r.key;
          return (
            <li key={r.key}>
              <Card className={cn("space-y-2 p-3", !r.include && "opacity-60", c?.status === "ERROR" && "border-red-300", c?.status === "DUPLICATE" && !r.addAnyway && "border-amber-300")}>
                <div className="flex items-start gap-3">
                  <input type="checkbox" aria-label={`Include ${r.name || "this row"}`} className="mt-3 size-5 shrink-0" checked={r.include} onChange={(e) => update(r.key, { include: e.target.checked })} />
                  <div className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_4.5rem] gap-2">
                    <input aria-label="Name" className={cn(inputCls, "font-medium")} placeholder="Name" value={r.name} maxLength={120} onChange={(e) => update(r.key, { name: e.target.value })} />
                    <input aria-label="Number of people" title="Number of people" type="number" inputMode="numeric" min={1} max={50} className={cn(inputCls, "text-center")} placeholder="1"
                      value={hasBreakdown(r) ? String(breakdownTotal(r)) : r.headcount} disabled={hasBreakdown(r)} onChange={(e) => update(r.key, { headcount: e.target.value })} />
                    <PhoneInput className="col-span-2" label="Calling number" defaultCountryCode={lists.defaultCountryCode} value={r.phone} onChange={(phone) => update(r.key, { phone })} />
                    {r.phones.length > 1 && (
                      <div className="col-span-2 flex flex-wrap gap-1.5" role="group" aria-label="Other numbers">
                        {r.phones.map((p) => <Chip key={p} selected={p === r.phone} onClick={() => update(r.key, { phone: p })}>{p}</Chip>)}
                      </div>
                    )}
                  </div>
                  <button type="button" aria-expanded={expanded} aria-label={expanded ? "Hide details" : "More details"} className="mt-1 grid size-10 shrink-0 place-items-center rounded-lg text-stone-600 hover:bg-stone-100" onClick={() => setOpen(expanded ? null : r.key)}>
                    {expanded ? <ChevronUp className="size-5" /> : <ChevronDown className="size-5" />}
                  </button>
                </div>

                {c?.status === "ERROR" && c.errors.map((e, n) => <p key={n} className="pl-8 text-sm text-red-700">{e.message}</p>)}
                {r.include && !r.phone.trim() && !r.whatsapp.trim() && <p className="pl-8 text-sm text-stone-500">No number yet. You can add it later.</p>}
                {!expanded && r.whatsapp && <p className="pl-8 text-sm text-stone-600">WhatsApp: {r.whatsapp}</p>}
                {c?.status === "DUPLICATE" && (
                  <div className="ml-8 rounded-lg bg-amber-50 p-2 text-sm text-amber-900">
                    {c.duplicateOf ? duplicateMessage(c.duplicateOf, c.sameBy!) : c.sameBy === "NAME" ? "The same name and category is higher up in this list." : "The same number is higher up in this list."}
                    {c.sameBy === "NAME" && !c.addNumberTo && " If this is someone else, add an initial or a second name."}
                    {c.addNumberTo && <> They have no number yet. <a className="font-medium underline" href={`/f/${lists.functionId}/guests/${c.addNumberTo}`} target="_blank" rel="noreferrer">Open them to add it</a></>}
                    <label className="mt-1 flex min-h-10 items-center gap-2 font-medium">
                      <input type="checkbox" className="size-5" checked={r.addAnyway} onChange={(e) => update(r.key, { addAnyway: e.target.checked })} /> Add anyway
                    </label>
                  </div>
                )}
                {!expanded && (r.category || r.location || r.notes) && (
                  <div className="flex flex-wrap gap-1 pl-8">
                    {r.category && <Badge>{r.category}</Badge>}
                    {r.location && <Badge>{r.location}</Badge>}
                    {r.notes && <span className="text-xs text-stone-500">{r.notes}</span>}
                  </div>
                )}

                {expanded && (
                  <div className="space-y-3 border-t border-stone-100 pt-3">
                    <PhoneField label="WhatsApp number, if it is different" defaultCountryCode={lists.defaultCountryCode} value={r.whatsapp} onChange={(whatsapp) => update(r.key, { whatsapp })} />
                    <div className="grid grid-cols-3 gap-2">
                      {([["Gents", "gents"], ["Ladies", "ladies"], [`Kids (<${lists.kidsAgeLimit})`, "kids"]] as const).map(([label, k]) => (
                        <Field key={k} label={label}>
                          <input type="number" inputMode="numeric" min={0} max={50} className={inputCls} value={r[k]} onChange={(e) => update(r.key, { [k]: e.target.value })} />
                        </Field>
                      ))}
                    </div>
                    <div className="flex flex-wrap gap-2" role="group" aria-label="Invited to">
                      {lists.subFunctions.map((s) => <Chip key={s.id} selected={r.subIds.includes(s.id)} onClick={() => update(r.key, { subIds: toggleSub(r, s.id) })}>{s.name}</Chip>)}
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {listSelect("Category", r.category, lists.categories, (v) => update(r.key, { category: v }))}
                      {listSelect("Location", r.location, lists.locations, (v) => update(r.key, { location: v }))}
                    </div>
                    <Field label="Notes"><input className={inputCls} maxLength={500} value={r.notes} onChange={(e) => update(r.key, { notes: e.target.value })} /></Field>
                    <div className="flex flex-wrap gap-2">
                      {i > 0 && (
                        <Button type="button" variant="secondary" onClick={() => setRows((all) => {
                          const at = all.findIndex((x) => x.key === r.key);
                          return at < 1 ? all : [...all.slice(0, at - 1), joinRows(all[at - 1], all[at]), ...all.slice(at + 1)];
                        })}>
                          <Users className="size-4" /> Same family as {rows[i - 1].name || "the one above"}
                        </Button>
                      )}
                      <Button type="button" variant="ghost" disabled={pending} onClick={() => void remove(r)}>
                        <Trash2 className="size-4" /> {removeLabel}
                      </Button>
                    </div>
                  </div>
                )}
              </Card>
            </li>
          );
        })}
      </ul>

      <div className="sticky bottom-16 z-10 bg-stone-50/90 py-2 backdrop-blur md:bottom-0">
        <Button className="w-full" disabled={pending || checking || !ready.length} onClick={() => void save()}>
          {pending ? "Saving…" : `Add ${ready.length} guest${ready.length === 1 ? "" : "s"}, ${ready.reduce((s, r) => s + people(r), 0)} people`}
        </Button>
      </div>
    </div>
  );
}

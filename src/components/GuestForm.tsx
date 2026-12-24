"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronUp, Plus, Trash2 } from "lucide-react";
import type { SameBy } from "@/lib/duplicates";
import { QUESTIONS, QUESTION_KEYS, type CustomQuestion, type Preferences } from "@/lib/preferences";
import type { GuestDto, MinimalCard } from "@/lib/services/guests";
import { api, ApiFailure, useAction } from "./api";
import { SaveError, useToast } from "./Feedback";
import { PhoneField } from "./PhoneInput";
import { QuestionFields } from "./QuestionFields";
import { Button, Card, Chip, Field, PlanBadge, inputCls } from "./ui";

type Opt = { id: string; name: string };
type SubOpt = Opt & { isMain: boolean };

interface Props {
  functionId: string;
  defaultCountryCode: string;
  kidsAgeLimit: number;
  subFunctions: SubOpt[];
  categories: Opt[];
  locations: Opt[];
  guest?: GuestDto;
  canVerify: boolean;
  canDelete: boolean;
  blockedMessage?: string | null;
  /** Which guest details this event's plan has. */
  care?: CareOptions;
}

export interface CareOptions {
  preferences: boolean;
  special: boolean;
  /** Already asked by the event's settings. */
  askAll: string[];
  askSpecial: string[];
  custom: CustomQuestion[];
}

interface Duplicate {
  message: string;
  by: SameBy;
  existing: MinimalCard;
  canEdit: boolean;
}

const lastKey = (fid: string) => `eventspro:last:${fid}`;

const num = (v: number | null | undefined) => (v === null || v === undefined ? "" : String(v));

export function GuestForm(props: Props) {
  const { functionId, guest, subFunctions } = props;
  const router = useRouter();
  const editing = !!guest;
  const readOnly = editing && !guest.canEdit;
  const mainId = subFunctions.find((s) => s.isMain)?.id ?? subFunctions[0]?.id;

  const [categories, setCategories] = useState(props.categories);
  const [name, setName] = useState(guest?.name ?? "");
  // Numbers typed without a code were saved with the event's country at that time.
  const [phone, setPhone] = useState(guest ? (guest.phone.startsWith("+") ? guest.phone : guest.phoneE164) : "");
  const [whatsapp, setWhatsapp] = useState(guest?.whatsapp ? (guest.whatsapp.startsWith("+") ? guest.whatsapp : guest.whatsappE164) : "");
  const [sameNumber, setSameNumber] = useState(!guest?.whatsapp);
  const [added, setAdded] = useState(0); // starts the number boxes afresh after each guest
  const [subIds, setSubIds] = useState<string[]>(guest?.subFunctions.map((s) => s.id) ?? (mainId ? [mainId] : []));
  const [categoryId, setCategoryId] = useState(guest?.category?.id ?? "");
  const [locationId, setLocationId] = useState(guest?.location?.id ?? "");
  const [headcount, setHeadcount] = useState(String(guest?.expectedHeadcount ?? 1));
  const hasBreakdown = !!guest && (guest.gentsCount !== null || guest.ladiesCount !== null || guest.kidsCount !== null);
  const [showBreakdown, setShowBreakdown] = useState(hasBreakdown);
  const [gents, setGents] = useState(num(guest?.gentsCount));
  const [ladies, setLadies] = useState(num(guest?.ladiesCount));
  const [kids, setKids] = useState(num(guest?.kidsCount));
  const [notes, setNotes] = useState(guest?.notes ?? "");
  const [isSpecial, setIsSpecial] = useState(guest?.isSpecial ?? false);
  const [prefs, setPrefs] = useState<Preferences>(guest?.preferences ?? {});
  const [prefsTouched, setPrefsTouched] = useState(false);
  const [askExtra, setAskExtra] = useState<string[]>(guest?.askExtra ?? []);
  const [planStatus, setPlanStatus] = useState(guest?.planStatus ?? "DRAFT");
  const [newCat, setNewCat] = useState<string | null>(null);
  const [dup, setDup] = useState<Duplicate | null>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const { pending, error, setError, run, retry } = useAction();
  const { toast, toastNode } = useToast();
  const nameRef = useRef<HTMLInputElement>(null);

  // Quick Add remembers the last sub-functions, category and location.
  useEffect(() => {
    if (editing) return;
    try {
      const last = JSON.parse(localStorage.getItem(lastKey(functionId)) ?? "null");
      if (last?.subIds?.length) setSubIds(last.subIds.filter((id: string) => subFunctions.some((s) => s.id === id)));
      if (last?.categoryId && props.categories.some((c) => c.id === last.categoryId)) setCategoryId(last.categoryId);
      if (last?.locationId && props.locations.some((l) => l.id === last.locationId)) setLocationId(last.locationId);
    } catch {
      /* ignore */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const breakdownTotal = [gents, ladies, kids].reduce((s, v) => s + (Number(v) || 0), 0);
  const breakdownUsed = showBreakdown && [gents, ladies, kids].some((v) => v !== "");

  const body = (force: boolean) => ({
    name,
    phone,
    whatsapp: sameNumber ? "" : whatsapp,
    subFunctionIds: subIds,
    categoryId: categoryId || null,
    locationId: locationId || null,
    expectedHeadcount: breakdownUsed ? breakdownTotal : Number(headcount) || 1,
    gentsCount: breakdownUsed ? gents : null,
    ladiesCount: breakdownUsed ? ladies : null,
    kidsCount: breakdownUsed ? kids : null,
    notes: notes || null,
    ...(props.care?.special ? { isSpecial } : {}),
    // Sent only when touched, so an open form does not undo what the guest just answered.
    ...(props.care?.preferences && prefsTouched ? { preferences: prefs } : {}),
    ...(props.care?.preferences ? { askExtra } : {}),
    ...(editing && props.canVerify ? { planStatus } : {}),
    force,
  });

  const save = (force = false) =>
    run(async () => {
      setFieldError(null);
      try {
        if (editing) {
          // A verifier who cannot edit the guest only changes the status.
          await api(`/api/guests/${guest.id}?functionId=${functionId}`, { method: "PATCH", body: readOnly ? { planStatus } : body(force) });
          router.push(`/f/${functionId}`);
          router.refresh();
          return;
        }
        await api(`/api/guests?functionId=${functionId}`, { body: body(force) });
      } catch (e) {
        if (e instanceof ApiFailure && e.code === "DUPLICATE") {
          setDup({ message: e.message, by: e.data.by, existing: e.data.existing, canEdit: e.data.canEdit });
          return;
        }
        if (e instanceof ApiFailure && e.status === 422) {
          setFieldError(e.message);
          return;
        }
        throw e;
      }
      localStorage.setItem(lastKey(functionId), JSON.stringify({ subIds, categoryId, locationId }));
      toast(`Added ${name}`);
      setDup(null);
      setName("");
      setPhone("");
      setWhatsapp("");
      setSameNumber(true);
      setAdded((n) => n + 1);
      setNotes("");
      setIsSpecial(false);
      setPrefs({});
      setPrefsTouched(false);
      setAskExtra([]);
      setHeadcount("1");
      setGents("");
      setLadies("");
      setKids("");
      nameRef.current?.focus();
      router.refresh();
    });

  const addCategory = () =>
    run(async () => {
      const n = (newCat ?? "").trim();
      if (!n) return;
      const r = await api<{ category: Opt; created: boolean }>(`/api/categories?functionId=${functionId}`, { body: { name: n } });
      if (!categories.some((c) => c.id === r.category.id)) setCategories([...categories, r.category].sort((a, b) => a.name.localeCompare(b.name)));
      setCategoryId(r.category.id);
      setNewCat(null);
      toast(r.created ? `Category "${r.category.name}" added` : `"${r.category.name}" already exists — selected`);
    });

  const remove = () =>
    run(async () => {
      if (!confirm(`Remove ${guest!.name} from the list?`)) return;
      await api(`/api/guests/${guest!.id}?functionId=${functionId}`, { method: "DELETE" });
      router.push(`/f/${functionId}`);
      router.refresh();
    });

  const toggleSub = (id: string) => setSubIds((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  if (props.blockedMessage && !editing) {
    return <Card className="text-center text-stone-600">{props.blockedMessage}</Card>;
  }

  return (
    <form
      className="mx-auto max-w-xl space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!readOnly) void save(false);
      }}
    >
      <SaveError error={error} onRetry={retry} onDismiss={() => setError(null)} />
      {fieldError && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{fieldError}</p>}
      {readOnly && <p className="rounded-xl bg-stone-100 p-3 text-sm text-stone-700">You can view this guest but not edit it.</p>}

      <Card className="space-y-4">
        <Field label="Full name / household name" required>
          <input ref={nameRef} className={inputCls} value={name} onChange={(e) => setName(e.target.value)} required minLength={2} maxLength={120} disabled={readOnly} autoComplete="off" />
        </Field>
        <PhoneField key={`phone-${added}`} label="Calling number (optional)" hint={phone ? undefined : "Leave it empty if you do not have it. You can add it later."}
          value={phone} onChange={setPhone} defaultCountryCode={props.defaultCountryCode} disabled={readOnly} />
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <input type="checkbox" className="size-5 shrink-0" checked={sameNumber} disabled={readOnly} onChange={(e) => setSameNumber(e.target.checked)} />
          WhatsApp is on the same number
        </label>
        {!sameNumber && (
          <PhoneField key={`whatsapp-${added}`} label="WhatsApp number" value={whatsapp} onChange={setWhatsapp} defaultCountryCode={props.defaultCountryCode} disabled={readOnly} />
        )}

        <div>
          <span className="mb-1 block text-sm font-medium text-stone-700">Invited to <span className="text-red-600">*</span></span>
          <div className="flex flex-wrap gap-2">
            {subFunctions.map((s) => (
              <Chip key={s.id} selected={subIds.includes(s.id)} onClick={() => !readOnly && toggleSub(s.id)} disabled={readOnly}>
                {s.name}
                {s.isMain && " ★"}
              </Chip>
            ))}
          </div>
          {subIds.length === 0 && <p className="mt-1 text-xs text-red-600">Choose at least one.</p>}
        </div>

        <Field label="Category">
          <div className="flex gap-2">
            <select className={inputCls} value={categoryId} onChange={(e) => setCategoryId(e.target.value)} disabled={readOnly}>
              <option value="">No category</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            {!readOnly && newCat === null && (
              <Button type="button" variant="secondary" onClick={() => setNewCat("")} aria-label="Add category">
                <Plus className="size-4" />
              </Button>
            )}
          </div>
        </Field>
        {newCat !== null && (
          <div className="flex gap-2">
            <input className={inputCls} placeholder="New category name" value={newCat} onChange={(e) => setNewCat(e.target.value)} autoFocus maxLength={60}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void addCategory(); } }} />
            <Button type="button" onClick={() => void addCategory()} disabled={pending || !newCat.trim()}>Add</Button>
            <Button type="button" variant="ghost" onClick={() => setNewCat(null)}>Cancel</Button>
          </div>
        )}

        <Field label="Current location">
          <select className={inputCls} value={locationId} onChange={(e) => setLocationId(e.target.value)} disabled={readOnly}>
            <option value="">Not set</option>
            {props.locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
        </Field>

        <div className="rounded-xl border border-stone-200 p-3">
          <div className="flex items-end gap-3">
            <Field label="Expected headcount" className="w-36">
              <input className={inputCls} type="number" inputMode="numeric" min={1} max={50} value={breakdownUsed ? String(breakdownTotal) : headcount}
                onChange={(e) => setHeadcount(e.target.value)} disabled={readOnly || breakdownUsed} />
            </Field>
            {!readOnly && (
              <button type="button" onClick={() => setShowBreakdown(!showBreakdown)} className="mb-2 inline-flex min-h-10 items-center gap-1 text-sm font-medium text-brand-700">
                {showBreakdown ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />} {showBreakdown ? "Hide breakdown" : "Add breakdown"}
              </button>
            )}
          </div>
          {showBreakdown && (
            <div className="mt-3 grid grid-cols-3 gap-2">
              {([["Gents", gents, setGents], ["Ladies", ladies, setLadies], [`Kids (<${props.kidsAgeLimit})`, kids, setKids]] as const).map(([label, v, set]) => (
                <Field key={label} label={label}>
                  <input className={inputCls} type="number" inputMode="numeric" min={0} max={50} value={v} onChange={(e) => set(e.target.value)} disabled={readOnly} />
                </Field>
              ))}
              <p className="col-span-3 text-xs text-stone-500">When filled, the headcount is the total of these. Leave blank if not known.</p>
            </div>
          )}
        </div>

        <Field label="Notes">
          <textarea className={inputCls} rows={2} maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} disabled={readOnly} />
        </Field>

        {props.care?.special && (
          <label className="flex min-h-11 items-start gap-3">
            <input type="checkbox" className="mt-0.5 size-5 shrink-0" checked={isSpecial} disabled={readOnly} onChange={(e) => setIsSpecial(e.target.checked)} />
            <span><span className="text-sm font-medium">Special guest</span><span className="block text-xs text-stone-500">A VIP, or someone travelling who may need a hotel or pickup. The guest does not see this.</span></span>
          </label>
        )}
        {props.care?.preferences && !readOnly && (
          <details className="rounded-xl border border-stone-200 p-3">
            <summary className="min-h-8 cursor-pointer text-sm font-medium">Preferences and travel{Object.keys(prefs).length > 0 && " (filled in)"}</summary>
            <div className="mt-3 space-y-5">
              <p className="text-sm text-stone-600">Fill in what you already know. A hotel, pickup or access request becomes a task for the team.</p>
              <QuestionFields keys={QUESTION_KEYS} custom={props.care.custom} value={prefs} onChange={(p) => { setPrefs(p); setPrefsTouched(true); }} />
              <div>
                <h3 className="mb-1 text-sm font-medium text-stone-700">Also ask this guest on their invitation</h3>
                <div className="flex flex-wrap gap-2">
                  {QUESTIONS.map((x) => {
                    const always = props.care!.askAll.includes(x.key) || (isSpecial && props.care!.askSpecial.includes(x.key));
                    return <Chip key={x.key} selected={always || askExtra.includes(x.key)} disabled={always} onClick={() => setAskExtra(askExtra.includes(x.key) ? askExtra.filter((k) => k !== x.key) : [...askExtra, x.key])}>{x.label}</Chip>;
                  })}
                </div>
              </div>
            </div>
          </details>
        )}

        {editing && (
          <Field label="Verification">
            {props.canVerify ? (
              <select className={inputCls} value={planStatus} onChange={(e) => setPlanStatus(e.target.value as typeof planStatus)} disabled={readOnly && !props.canVerify}>
                <option value="DRAFT">Draft</option>
                <option value="VERIFIED">Verified</option>
                <option value="EXCLUDED">Excluded</option>
              </select>
            ) : (
              <div><PlanBadge status={planStatus} /></div>
            )}
          </Field>
        )}
        {editing && <p className="text-xs text-stone-500">Added by {guest.addedBy.displayName}</p>}
      </Card>

      {dup && (
        <DuplicateDialog
          dup={dup}
          href={dup.canEdit ? `/f/${functionId}/guests/${dup.existing.id}` : null}
          anyway={editing ? "Save anyway" : "Add anyway"}
          onAnyway={() => { setDup(null); void save(true); }}
          onClose={() => {
            setDup(null);
            // Ready to type an initial or a second name.
            const box = dup.by === "NAME" ? nameRef.current : null;
            if (box) setTimeout(() => { box.focus(); box.setSelectionRange(box.value.length, box.value.length); });
          }}
        />
      )}

      <div className="sticky bottom-16 z-10 flex gap-2 bg-stone-50/90 py-2 backdrop-blur md:bottom-0">
        {(!readOnly || (editing && props.canVerify)) && (
          <Button type="submit" className="flex-1" disabled={pending || subIds.length === 0}>
            {pending ? "Saving…" : editing ? "Save changes" : "Add guest"}
          </Button>
        )}
        {editing && props.canDelete && (
          <Button type="button" variant="secondary" onClick={() => void remove()} aria-label="Remove guest">
            <Trash2 className="size-4" />
          </Button>
        )}
      </div>
      {toastNode}
    </form>
  );
}

/** Asks before the same person is saved twice. */
function DuplicateDialog({ dup, href, anyway, onAnyway, onClose }: { dup: Duplicate; href: string | null; anyway: string; onAnyway: () => void; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
  }, []);
  const byName = dup.by === "NAME";
  return (
    <dialog ref={ref} aria-labelledby="dup-title" onCancel={(e) => { e.preventDefault(); onClose(); }}
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl bg-white p-5 text-stone-900 shadow-xl backdrop:bg-stone-900/50">
      <h2 id="dup-title" className="text-lg font-semibold">{dup.message}</h2>
      <p className="mt-1 text-sm text-stone-600">Invited to: {dup.existing.subFunctions.join(", ") || "nothing yet"}</p>
      <p className="mt-3 text-stone-700">
        {byName ? "Do you still want to add this guest? If it is someone else, add an initial or a second name so you can tell them apart." : "Another guest has this number. Do you still want to add this guest?"}
      </p>
      <div className="mt-4 grid gap-2">
        <Button type="button" onClick={onClose}>{byName ? "Change the name" : "Go back"}</Button>
        <Button type="button" variant="secondary" onClick={onAnyway}>{anyway}</Button>
        {href && <Link href={href} className="inline-flex min-h-11 items-center justify-center text-sm font-semibold text-brand-700 underline">Open the guest already on the list</Link>}
      </div>
    </dialog>
  );
}

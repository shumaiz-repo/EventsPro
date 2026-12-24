"use client";

import { Plus, Trash2 } from "lucide-react";
import { PhoneInput } from "./PhoneInput";
import { Button, Field, inputCls } from "./ui";

export type ProfileKind = "WEDDING" | "COUPLE" | "HOST" | "ALUMNI" | "NONE";

export interface Relative {
  name: string;
  relation: string;
  side: "BRIDE" | "GROOM" | "HOST";
  showOnCard: boolean;
}

export interface ProfileState {
  brideName: string;
  brideFatherName: string;
  brideMotherName: string;
  brideHouseName: string;
  bridePlace: string;
  groomName: string;
  groomFatherName: string;
  groomMotherName: string;
  groomHouseName: string;
  groomPlace: string;
  invitationNote: string;
  extra: Record<string, string>;
  rsvpContacts: { name: string; phone: string }[];
  relatives: Relative[];
}

export const emptyProfile = (): ProfileState => ({
  brideName: "", brideFatherName: "", brideMotherName: "", brideHouseName: "", bridePlace: "",
  groomName: "", groomFatherName: "", groomMotherName: "", groomHouseName: "", groomPlace: "",
  invitationNote: "", extra: {}, rsvpContacts: [], relatives: [],
});

const EXTRA_FIELDS: Partial<Record<ProfileKind, string[]>> = {
  HOST: ["Host family", "Occasion"],
  ALUMNI: ["Institution", "Batch / year"],
};

type Side = "bride" | "groom";
const PERSON_FIELDS = [
  ["Name", "Name"],
  ["FatherName", "Father's name"],
  ["MotherName", "Mother's name"],
  ["HouseName", "House / family name"],
  ["Place", "Place"],
] as const;

/** Converts the form state into the API payload (blank -> null). */
export function profilePayload(p: ProfileState) {
  const { relatives, rsvpContacts, extra, ...rest } = p;
  const clean = Object.fromEntries(Object.entries(rest).map(([k, v]) => [k, v.trim() || null]));
  const extraClean = Object.fromEntries(Object.entries(extra).filter(([, v]) => v.trim()));
  return {
    ...clean,
    extra: Object.keys(extraClean).length ? extraClean : null,
    rsvpContacts: rsvpContacts.filter((c) => c.name.trim() || c.phone.trim()),
    relatives: relatives.filter((r) => r.name.trim() && r.relation.trim()),
  };
}

export function ProfileFields({
  kind,
  value,
  onChange,
}: {
  kind: ProfileKind;
  value: ProfileState;
  onChange: (v: ProfileState) => void;
}) {
  const set = (patch: Partial<ProfileState>) => onChange({ ...value, ...patch });
  const couple = kind === "WEDDING" || kind === "COUPLE";
  const sides: Relative["side"][] = couple ? ["BRIDE", "GROOM"] : ["HOST"];

  const person = (side: Side, title: string) => (
    <fieldset className="space-y-3 rounded-xl border border-stone-200 p-3">
      <legend className="px-1 text-sm font-semibold">{title}</legend>
      {PERSON_FIELDS.map(([suffix, label]) => {
        const key = `${side}${suffix}` as keyof ProfileState;
        return (
          <Field key={key} label={label}>
            <input className={inputCls} value={value[key] as string} onChange={(e) => set({ [key]: e.target.value } as Partial<ProfileState>)} />
          </Field>
        );
      })}
    </fieldset>
  );

  const updateRelative = (i: number, patch: Partial<Relative>) =>
    set({ relatives: value.relatives.map((r, j) => (j === i ? { ...r, ...patch } : r)) });

  return (
    <div className="space-y-4">
      {couple && (
        <div className="grid gap-3 md:grid-cols-2">
          {person("bride", "Bride")}
          {person("groom", "Groom")}
        </div>
      )}
      {EXTRA_FIELDS[kind]?.map((label) => (
        <Field key={label} label={label}>
          <input className={inputCls} value={value.extra[label] ?? ""} onChange={(e) => set({ extra: { ...value.extra, [label]: e.target.value } })} />
        </Field>
      ))}

      {kind !== "NONE" && (
        <fieldset className="space-y-2 rounded-xl border border-stone-200 p-3">
          <legend className="px-1 text-sm font-semibold">Relatives for the card</legend>
          {value.relatives.length === 0 && <p className="text-sm text-stone-500">e.g. grandparents and uncles named on the invitation card.</p>}
          {value.relatives.map((r, i) => (
            <div key={i} className="grid grid-cols-2 gap-2 border-b border-stone-100 pb-2 md:grid-cols-[2fr_1.5fr_1fr_auto_auto] md:items-center">
              <input className={inputCls} placeholder="Name" value={r.name} onChange={(e) => updateRelative(i, { name: e.target.value })} />
              <input className={inputCls} placeholder="Relation (e.g. Uncle)" value={r.relation} onChange={(e) => updateRelative(i, { relation: e.target.value })} />
              {sides.length > 1 ? (
                <select className={inputCls} value={r.side} onChange={(e) => updateRelative(i, { side: e.target.value as Relative["side"] })}>
                  <option value="BRIDE">Bride&apos;s side</option>
                  <option value="GROOM">Groom&apos;s side</option>
                </select>
              ) : (
                <span />
              )}
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" className="size-5" checked={r.showOnCard} onChange={(e) => updateRelative(i, { showOnCard: e.target.checked })} />
                On card
              </label>
              <button type="button" aria-label="Remove" className="justify-self-end p-2 text-stone-500" onClick={() => set({ relatives: value.relatives.filter((_, j) => j !== i) })}>
                <Trash2 className="size-4" />
              </button>
            </div>
          ))}
          <Button type="button" variant="secondary" onClick={() => set({ relatives: [...value.relatives, { name: "", relation: "", side: sides[0], showOnCard: true }] })}>
            <Plus className="size-4" /> Add relative
          </Button>
        </fieldset>
      )}

      <Field label="Invitation note" hint="Optional text for the card.">
        <textarea className={inputCls} rows={3} value={value.invitationNote} onChange={(e) => set({ invitationNote: e.target.value })} />
      </Field>

      <fieldset className="space-y-2 rounded-xl border border-stone-200 p-3">
        <legend className="px-1 text-sm font-semibold">RSVP contacts</legend>
        {value.rsvpContacts.map((c, i) => (
          <div key={i} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_auto]">
            <input className={inputCls} placeholder="Name" value={c.name} onChange={(e) => set({ rsvpContacts: value.rsvpContacts.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })} />
            <PhoneInput className="order-last col-span-2 sm:order-none sm:col-span-1" label={`Phone of ${c.name || "this contact"}`} value={c.phone} onChange={(phone) => set({ rsvpContacts: value.rsvpContacts.map((x, j) => (j === i ? { ...x, phone } : x)) })} />
            <button type="button" aria-label="Remove" className="p-2 text-stone-500" onClick={() => set({ rsvpContacts: value.rsvpContacts.filter((_, j) => j !== i) })}>
              <Trash2 className="size-4" />
            </button>
          </div>
        ))}
        {value.rsvpContacts.length < 10 && (
          <Button type="button" variant="secondary" onClick={() => set({ rsvpContacts: [...value.rsvpContacts, { name: "", phone: "" }] })}>
            <Plus className="size-4" /> Add contact
          </Button>
        )}
      </fieldset>
    </div>
  );
}

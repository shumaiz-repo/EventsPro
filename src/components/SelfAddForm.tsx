"use client";

import { useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { api, useAction } from "./api";
import { SaveError } from "./Feedback";
import { PhoneField } from "./PhoneInput";
import { Button, Card, Field, inputCls } from "./ui";

const EMPTY = { name: "", phone: "", gentsCount: "", ladiesCount: "", kidsCount: "", locationId: "", notes: "", website: "" };

export function SelfAddForm({ token, kidsAgeLimit, defaultCountryCode, locations }: { token: string; kidsAgeLimit: number; defaultCountryCode: string; locations: { id: string; name: string }[] }) {
  const [v, setV] = useState(EMPTY);
  const [done, setDone] = useState(false);
  const { pending, error, setError, run, retry } = useAction();
  const set = (k: keyof typeof EMPTY) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setV({ ...v, [k]: e.target.value });
  const total = (Number(v.gentsCount) || 0) + (Number(v.ladiesCount) || 0) + (Number(v.kidsCount) || 0);

  if (done) {
    return (
      <Card className="space-y-3 p-6 text-center">
        <CheckCircle2 className="mx-auto size-10 text-emerald-600" />
        <h2 className="text-xl font-bold">Thank you</h2>
        <p className="text-stone-600">Your details were sent to the family.</p>
        <Button variant="secondary" onClick={() => { setV(EMPTY); setDone(false); }}>Add another family</Button>
      </Card>
    );
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void run(async () => {
          await api(`/api/self-add/${encodeURIComponent(token)}`, { body: v });
          setDone(true);
        });
      }}
    >
      <Card className="space-y-4 p-5">
        <SaveError error={error} onRetry={retry} onDismiss={() => setError(null)} />
        <Field label="Your name or family name" required><input className={inputCls} value={v.name} onChange={set("name")} required minLength={2} maxLength={120} autoComplete="name" /></Field>
        <PhoneField label="Phone number" required hint="Choose the country first if you live abroad." defaultCountryCode={defaultCountryCode} value={v.phone} onChange={(phone) => setV({ ...v, phone })} autoComplete="tel" />
        <fieldset>
          <legend className="mb-1 text-sm font-medium text-stone-700">How many of you are coming?</legend>
          <div className="grid grid-cols-3 gap-2">
            {([["Gents", "gentsCount"], ["Ladies", "ladiesCount"], [`Kids under ${kidsAgeLimit}`, "kidsCount"]] as const).map(([label, k]) => (
              <Field key={k} label={label} className="flex flex-col justify-end"><input className={inputCls} type="number" inputMode="numeric" min={0} max={50} value={v[k]} onChange={set(k)} /></Field>
            ))}
          </div>
          <p className="mt-1 text-xs text-stone-500">{total ? `${total} in total` : "Leave blank if you are not sure yet."}</p>
        </fieldset>
        <Field label="Where do you live now?">
          <select className={inputCls} value={v.locationId} onChange={set("locationId")}>
            <option value="">Choose</option>
            {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
        </Field>
        <Field label="Message for the family"><input className={inputCls} value={v.notes} onChange={set("notes")} maxLength={300} /></Field>
        <input className="hidden" name="website" tabIndex={-1} autoComplete="off" aria-hidden value={v.website} onChange={set("website")} />
        <Button type="submit" className="w-full" disabled={pending}>{pending ? "Sending…" : "Send"}</Button>
        <p className="text-xs text-stone-500">Only the people organising this event see what you send.</p>
      </Card>
    </form>
  );
}

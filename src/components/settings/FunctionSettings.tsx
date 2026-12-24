"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Lock, Unlock } from "lucide-react";
import { api, useAction } from "../api";
import { SaveError, useToast } from "../Feedback";
import { CountryOptions, PhoneField } from "../PhoneInput";
import { ProfileFields, profilePayload, type ProfileKind, type ProfileState } from "../ProfileFields";
import { Button, Card, Field, inputCls } from "../ui";

interface Fn {
  id: string;
  name: string;
  eventDate: string;
  venueName: string;
  venueCity: string;
  hostName: string;
  hostPhone: string;
  notes: string;
  defaultCountryCode: string;
  kidsAgeLimit: number;
  kidPlateFactor: number;
  foodBufferPct: number;
  isListFinalized: boolean;
  typeLabel: string;
}

export function FunctionSettings({ fn }: { fn: Fn }) {
  const router = useRouter();
  const [v, setV] = useState(fn);
  const { pending, error, setError, run, retry } = useAction();
  const { toast, toastNode } = useToast();
  const set = (k: keyof Fn) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setV({ ...v, [k]: e.target.value });

  const save = (patch: object, msg = "Saved") =>
    run(async () => {
      await api(`/api/functions/${fn.id}`, { method: "PATCH", body: patch });
      toast(msg);
      router.refresh();
    });

  return (
    <div className="space-y-4">
      <SaveError error={error} onRetry={retry} onDismiss={() => setError(null)} />

      <Card className={v.isListFinalized ? "border-amber-300 bg-amber-50" : ""}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-semibold">List finalized: {fn.isListFinalized ? "Yes" : "No"}</h2>
            <p className="text-sm text-stone-600">When finalized, contributors can no longer add, edit or import guests. Managers and you still can.</p>
          </div>
          <Button
            variant={fn.isListFinalized ? "secondary" : "primary"}
            disabled={pending}
            onClick={() => {
              if (fn.isListFinalized || confirm("Finalize the guest list? Contributors will no longer be able to add guests.")) {
                setV({ ...v, isListFinalized: !fn.isListFinalized });
                void save({ isListFinalized: !fn.isListFinalized }, fn.isListFinalized ? "List reopened" : "List finalized");
              }
            }}
          >
            {fn.isListFinalized ? <><Unlock className="size-4" /> Reopen list</> : <><Lock className="size-4" /> Finalize list</>}
          </Button>
        </div>
      </Card>

      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void save({ name: v.name, eventDate: v.eventDate, venueName: v.venueName, venueCity: v.venueCity, hostName: v.hostName, hostPhone: v.hostPhone, notes: v.notes }); }}>
        <Card className="space-y-4">
          <h2 className="font-semibold">Basics <span className="text-sm font-normal text-stone-500">· {fn.typeLabel}</span></h2>
          <Field label="Function name" required><input className={inputCls} value={v.name} onChange={set("name")} required minLength={2} /></Field>
          <Field label="Main event date" required><input type="date" className={inputCls} value={v.eventDate} onChange={set("eventDate")} required /></Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Main venue" required><input className={inputCls} value={v.venueName} onChange={set("venueName")} required /></Field>
            <Field label="Town or city" required><input className={inputCls} value={v.venueCity} onChange={set("venueCity")} required /></Field>
            <Field label="Host or contact name" required><input className={inputCls} value={v.hostName} onChange={set("hostName")} required /></Field>
            <PhoneField label="Contact phone" value={v.hostPhone} onChange={(hostPhone) => setV({ ...v, hostPhone })} defaultCountryCode={fn.defaultCountryCode} />
          </div>
          <Field label="Notes"><textarea className={inputCls} rows={2} value={v.notes} onChange={set("notes")} /></Field>
          <Button type="submit" disabled={pending}>Save basics</Button>
        </Card>
      </form>

      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void save({ defaultCountryCode: v.defaultCountryCode, kidsAgeLimit: Number(v.kidsAgeLimit), kidPlateFactor: Number(v.kidPlateFactor), foodBufferPct: Number(v.foodBufferPct) }); }}>
        <Card className="space-y-4">
          <h2 className="font-semibold">Phone and report settings</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Usual country for phone numbers" hint="Chosen for you when someone adds a number, and used for lists without a country code."><select className={inputCls} value={v.defaultCountryCode} onChange={(e) => setV({ ...v, defaultCountryCode: e.target.value })}><CountryOptions current={v.defaultCountryCode} /></select></Field>
            <Field label="Kids are under (age)"><input type="number" min={1} max={18} className={inputCls} value={v.kidsAgeLimit} onChange={set("kidsAgeLimit")} /></Field>
            <Field label="Plates per kid" hint="0.5 = half a plate"><input type="number" min={0} max={1} step={0.1} className={inputCls} value={v.kidPlateFactor} onChange={set("kidPlateFactor")} /></Field>
            <Field label="Food buffer %"><input type="number" min={0} max={100} className={inputCls} value={v.foodBufferPct} onChange={set("foodBufferPct")} /></Field>
          </div>
          <Button type="submit" disabled={pending}>Save settings</Button>
        </Card>
      </form>

      {toastNode}
    </div>
  );
}

export function ProfileSettings({ functionId, kind, initial, completion }: { functionId: string; kind: ProfileKind; initial: ProfileState; completion: number }) {
  const router = useRouter();
  const [profile, setProfile] = useState(initial);
  const { pending, error, setError, run, retry } = useAction();
  const { toast, toastNode } = useToast();

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        void run(async () => {
          await api(`/api/functions/${functionId}/profile`, { method: "PUT", body: profilePayload(profile) });
          toast("Card details saved");
          router.refresh();
        });
      }}
    >
      <SaveError error={error} onRetry={retry} onDismiss={() => setError(null)} />
      <Card className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="font-semibold">Card details</h2>
            <p className="text-sm text-stone-600">Stored for the invitation card builder in a later version. Not needed to add guests.</p>
          </div>
          <div className="shrink-0 text-right">
            <div className="text-2xl font-bold">{completion}%</div>
            <div className="text-xs text-stone-500">complete</div>
          </div>
        </div>
        <ProfileFields kind={kind} value={profile} onChange={setProfile} />
        <Button type="submit" disabled={pending}>Save card details</Button>
      </Card>
      {toastNode}
    </form>
  );
}

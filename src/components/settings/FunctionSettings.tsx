"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Lock, Unlock } from "lucide-react";
import { AI_PROVIDERS, AI_PROVIDER_KEYS, type AiProviderKey } from "@/lib/ai-options";
import { api, useAction } from "../api";
import { SaveError, useToast } from "../Feedback";
import { ProfileFields, profilePayload, type ProfileKind, type ProfileState } from "../ProfileFields";
import { Button, Card, Chip, Field, inputCls } from "../ui";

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
  aiEnabled: boolean;
  aiProvider: AiProviderKey;
  typeLabel: string;
}

export function FunctionSettings({
  fn,
  entitlement,
  aiReady,
}: {
  fn: Fn;
  /** AI services that have an API key on the server. */
  aiReady: AiProviderKey[];
  entitlement: { maxApprovedMembers: number; maxSubFunctions: number; canExportCsv: boolean; canSendInvites: boolean; canBuildCards: boolean; approvedCount: number };
}) {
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
            <Field label="Contact phone"><input className={inputCls} inputMode="tel" value={v.hostPhone} onChange={set("hostPhone")} /></Field>
          </div>
          <Field label="Notes"><textarea className={inputCls} rows={2} value={v.notes} onChange={set("notes")} /></Field>
          <Button type="submit" disabled={pending}>Save basics</Button>
        </Card>
      </form>

      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void save({ defaultCountryCode: v.defaultCountryCode, kidsAgeLimit: Number(v.kidsAgeLimit), kidPlateFactor: Number(v.kidPlateFactor), foodBufferPct: Number(v.foodBufferPct) }); }}>
        <Card className="space-y-4">
          <h2 className="font-semibold">Phone and report settings</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Default country code" hint="Used for numbers typed without a code."><input className={inputCls} value={v.defaultCountryCode} onChange={set("defaultCountryCode")} pattern="\+\d{1,3}" /></Field>
            <Field label="Kids are under (age)"><input type="number" min={1} max={18} className={inputCls} value={v.kidsAgeLimit} onChange={set("kidsAgeLimit")} /></Field>
            <Field label="Plates per kid" hint="0.5 = half a plate"><input type="number" min={0} max={1} step={0.1} className={inputCls} value={v.kidPlateFactor} onChange={set("kidPlateFactor")} /></Field>
            <Field label="Food buffer %"><input type="number" min={0} max={100} className={inputCls} value={v.foodBufferPct} onChange={set("foodBufferPct")} /></Field>
          </div>
          <Button type="submit" disabled={pending}>Save settings</Button>
        </Card>
      </form>

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="max-w-xl">
            <h2 className="font-semibold">Assistant: {fn.aiEnabled ? "On" : "Off"}</h2>
            <p className="text-sm text-stone-600">
              Adds guests from a typed message, a pasted list or a screenshot. Names and numbers sent to it go to the AI service you choose here, and most messages cost a little.
            </p>
          </div>
          <Button variant={fn.aiEnabled ? "secondary" : "primary"} disabled={pending} onClick={() => void save({ aiEnabled: !fn.aiEnabled }, fn.aiEnabled ? "Assistant turned off" : "Assistant turned on")}>
            {fn.aiEnabled ? "Turn off" : "Turn on"}
          </Button>
        </div>
        <div className="mt-4 space-y-2">
          <h3 className="text-sm font-medium text-stone-700">AI service</h3>
          <div className="flex flex-wrap gap-2" role="group" aria-label="AI service">
            {AI_PROVIDER_KEYS.map((k) => (
              <Chip key={k} selected={fn.aiProvider === k} onClick={() => { if (!pending && fn.aiProvider !== k) void save({ aiProvider: k }, `Now using ${AI_PROVIDERS[k].label}`); }}>
                {AI_PROVIDERS[k].label}{!aiReady.includes(k) && " (no key)"}
              </Chip>
            ))}
          </div>
          {!aiReady.includes(fn.aiProvider) && (
            <p className="text-sm text-amber-800">
              {AI_PROVIDERS[fn.aiProvider].label} needs an API key before it works. Add <code className="break-all">{AI_PROVIDERS[fn.aiProvider].keyName}</code> to the server&apos;s <code>.env</code> file. The README explains how.
            </p>
          )}
          {fn.aiProvider === "GEMINI" && (
            <p className="text-sm text-stone-600">With a free Gemini key, Google may use what you send to improve its products. With a paid key it does not.</p>
          )}
        </div>
      </Card>

      <Card>
        <h2 className="font-semibold">Plan limits</h2>
        <ul className="mt-2 grid gap-1 text-sm text-stone-700 sm:grid-cols-2">
          <li>Approved members: {entitlement.approvedCount} of {entitlement.maxApprovedMembers}</li>
          <li>Sub-functions: up to {entitlement.maxSubFunctions}</li>
          <li>CSV export: {entitlement.canExportCsv ? "on" : "off"}</li>
          <li>Sending invitations: {entitlement.canSendInvites ? "on" : "not yet available"}</li>
          <li>Card builder: {entitlement.canBuildCards ? "on" : "not yet available"}</li>
        </ul>
      </Card>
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

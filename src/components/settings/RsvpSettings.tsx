"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { FEATURES, type Feature } from "@/lib/plans";
import type { CustomQuestion } from "@/lib/preferences";
import { api, useAction } from "../api";
import { SaveError, useToast } from "../Feedback";
import { QuestionPicker } from "../QuestionFields";
import { Badge, Button, Card, Chip, Field, inputCls } from "../ui";

export interface RsvpSettingsValue {
  rsvpEnabled: boolean;
  rsvpDeadline: string;
  rsvpLimitToInvited: boolean;
  guestMessages: boolean;
  passEnabled: boolean;
  timeZone: string;
  eventStatus: "ACTIVE" | "POSTPONED" | "CANCELLED";
  statusNote: string;
  askAll: string[];
  askSpecial: string[];
  customQuestions: CustomQuestion[];
  inviteText: string;
  inviteGuestLink: boolean;
}

function Toggle({ label, hint, checked, onChange, disabled }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <label className="flex min-h-11 items-start gap-3">
      <input type="checkbox" className="mt-0.5 size-5 shrink-0" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span><span className="font-medium">{label}</span>{hint && <span className="block text-sm text-stone-600">{hint}</span>}</span>
    </label>
  );
}

export function RsvpSettings({ functionId, initial, features, defaultInviteText, timeZones }: {
  functionId: string;
  initial: RsvpSettingsValue;
  features: Feature[];
  defaultInviteText: string;
  timeZones: string[];
}) {
  const router = useRouter();
  const [v, setV] = useState({ ...initial, inviteText: initial.inviteText || defaultInviteText });
  const { pending, error, setError, run, retry } = useAction();
  const { toast, toastNode } = useToast();
  const has = (f: Feature) => features.includes(f);
  const set = <K extends keyof RsvpSettingsValue>(k: K, value: RsvpSettingsValue[K]) => setV({ ...v, [k]: value });
  const missing = (f: Feature) => !has(f) && <Badge tone="amber">Not in this plan</Badge>;

  const save = () =>
    run(async () => {
      if (v.eventStatus === "CANCELLED" && initial.eventStatus !== "CANCELLED" && !confirm("Mark this event as cancelled? Guests will see it on their invitation and can no longer reply.")) return;
      await api(`/api/functions/${functionId}`, {
        method: "PATCH",
        body: {
          ...v,
          inviteText: v.inviteText.trim() === defaultInviteText.trim() ? "" : v.inviteText,
          customQuestions: has("CUSTOM_QUESTIONS") ? v.customQuestions.filter((q) => q.label.trim()) : undefined,
          // Leave what this plan does not have as it was, so nothing is lost if the plan comes back.
          askAll: has("PREFERENCES") ? v.askAll : undefined,
          askSpecial: has("SPECIAL_CARE") ? v.askSpecial : undefined,
          passEnabled: has("ENTRY_PASS") ? v.passEnabled : undefined,
          rsvpEnabled: has("RSVP") ? v.rsvpEnabled : undefined,
        },
      });
      toast("Saved");
      router.refresh();
    });

  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <Card className="space-y-4">
        <h2 className="font-semibold">Replies {missing("RSVP")}</h2>
        <Toggle label="Guests can confirm if they are coming" hint="Each guest answers on their own private link. Replying is optional." checked={v.rsvpEnabled} disabled={!has("RSVP")} onChange={(x) => set("rsvpEnabled", x)} />
        {v.rsvpEnabled && (
          <>
            <Field label="Reply by" hint="Guests can change their reply until the end of this day. Leave empty for no deadline."><input type="date" className={inputCls} value={v.rsvpDeadline} onChange={(e) => set("rsvpDeadline", e.target.value)} /></Field>
            <Toggle label="Do not allow more people than invited" hint="Uses the expected headcount of each guest as the limit." checked={v.rsvpLimitToInvited} onChange={(x) => set("rsvpLimitToInvited", x)} />
          </>
        )}
        <Toggle label="Guests can send messages and greetings" hint="Also for those who cannot come. Messages are saved with the event." checked={v.guestMessages} onChange={(x) => set("guestMessages", x)} />
        <Toggle label="Give confirmed guests a QR entry pass" hint="The pass shows on their invitation. Your team scans it at the entrance." checked={v.passEnabled && has("ENTRY_PASS")} disabled={!has("ENTRY_PASS")} onChange={(x) => set("passEnabled", x)} />
        {missing("ENTRY_PASS")}
      </Card>

      <Card className="space-y-3">
        <h2 className="font-semibold">Ask every guest {missing("PREFERENCES")}</h2>
        <p className="text-sm text-stone-600">Guests who are coming see these questions. None of them is required.</p>
        <QuestionPicker value={v.askAll} disabled={!has("PREFERENCES")} onChange={(x) => set("askAll", x)} />
      </Card>
      <Card className="space-y-3">
        <h2 className="font-semibold">Also ask special guests {missing("SPECIAL_CARE")}</h2>
        <p className="text-sm text-stone-600">Mark a guest as special on their page. Hotel, pickup and access requests become tasks you can give to anyone on the team.</p>
        <QuestionPicker value={v.askSpecial} disabled={!has("SPECIAL_CARE")} onChange={(x) => set("askSpecial", x)} />
      </Card>
      <Card className="space-y-3">
        <h2 className="font-semibold">Your own questions {missing("CUSTOM_QUESTIONS")}</h2>
        {has("CUSTOM_QUESTIONS") ? (
          <>
            <p className="text-sm text-stone-600">For example T-shirt size, song request or company name.</p>
            {v.customQuestions.map((q, i) => (
              <div key={q.id} className="flex gap-2">
                <input aria-label={`Question ${i + 1}`} className={inputCls} maxLength={160} value={q.label} onChange={(e) => set("customQuestions", v.customQuestions.map((x) => (x.id === q.id ? { ...x, label: e.target.value } : x)))} />
                <Button type="button" variant="ghost" onClick={() => set("customQuestions", v.customQuestions.filter((x) => x.id !== q.id))}>Remove</Button>
              </div>
            ))}
            {v.customQuestions.length < 10 && <Button type="button" variant="secondary" onClick={() => set("customQuestions", [...v.customQuestions, { id: Math.random().toString(36).slice(2, 10), label: "" }])}>Add a question</Button>}
          </>
        ) : <p className="text-sm text-stone-600">{FEATURES.CUSTOM_QUESTIONS.hint}.</p>}
      </Card>

      <Card className="space-y-3">
        <h2 className="font-semibold">Invitation message</h2>
        <Field label="Text" hint="Used when you invite by your own WhatsApp or SMS, in any language. {name}, {event}, {date}, {venue}, {host}, {link} and {card} are filled in for each guest. A chosen card is added at the end when {card} is not in the text.">
          <textarea className={inputCls} rows={9} maxLength={1500} value={v.inviteText} onChange={(e) => set("inviteText", e.target.value)} />
        </Field>
        <Toggle label="Include the guest's private reply link" hint="Off: the paragraph with {link} is left out. Turn it on when guests should reply online." checked={v.inviteGuestLink} onChange={(x) => set("inviteGuestLink", x)} />
        {v.inviteText !== defaultInviteText && <Button type="button" variant="ghost" onClick={() => set("inviteText", defaultInviteText)}>Use the original text</Button>}
      </Card>

      <Card className="space-y-4">
        <h2 className="font-semibold">Event status</h2>
        <div className="flex flex-wrap gap-2">
          {([["ACTIVE", "Going ahead"], ["POSTPONED", "Postponed"], ["CANCELLED", "Cancelled"]] as const).map(([k, label]) => <Chip key={k} selected={v.eventStatus === k} onClick={() => set("eventStatus", k)}>{label}</Chip>)}
        </div>
        {v.eventStatus !== "ACTIVE" && <Field label="Note for guests"><input className={inputCls} maxLength={300} value={v.statusNote} onChange={(e) => set("statusNote", e.target.value)} /></Field>}
        <Field label="Time zone of the event" hint="Decides when the reply deadline ends.">
          <select className={inputCls} value={v.timeZone} onChange={(e) => set("timeZone", e.target.value)}>{timeZones.map((z) => <option key={z}>{z}</option>)}</select>
        </Field>
      </Card>

      <SaveError error={error} onRetry={retry} onDismiss={() => setError(null)} />
      <Button type="submit" className="w-full sm:w-auto" disabled={pending}>{pending ? "Saving…" : "Save"}</Button>
      {toastNode}
    </form>
  );
}

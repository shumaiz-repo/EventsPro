"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { getRsvpForGuest } from "@/lib/services/rsvp";
import { api, useAction } from "./api";
import { SaveError, useToast } from "./Feedback";
import { RsvpBadge } from "./InviteList";
import { Button, Card, Chip, Field, inputCls } from "./ui";

const VIA: Record<string, string> = { WEB: "on the invitation page", WHATSAPP: "on WhatsApp", ORGANISER: "recorded by the team" };

/** The guest's answer and messages. The team can record an answer given by phone or in person. */
export function RsvpPanel({ functionId, guestId, data, canRecord }: { functionId: string; guestId: string; data: Awaited<ReturnType<typeof getRsvpForGuest>>; canRecord: boolean }) {
  const router = useRouter();
  const { pending, error, setError, run, retry } = useAction();
  const { toast, toastNode } = useToast();
  const [answers, setAnswers] = useState<Record<string, string>>(Object.fromEntries(data.parts.filter((p) => p.answer !== "PENDING").map((p) => [p.id, p.answer])));
  const [headcount, setHeadcount] = useState(String(data.headcount ?? data.expected));
  return (
    <Card className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-semibold">Reply</h2>
        {data.status === "PENDING" ? <span className="text-sm text-stone-600">No reply yet</span> : <RsvpBadge status={data.status} />}
        {data.via && <span className="text-sm text-stone-600">{VIA[data.via]}</span>}
      </div>
      {canRecord && (
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void run(async () => { await api(`/api/guests/${guestId}/rsvp?functionId=${functionId}`, { body: { answers, headcount } }); toast("Reply saved"); router.refresh(); }); }}>
          {data.parts.map((p) => (
            <fieldset key={p.id}>
              {data.parts.length > 1 && <legend className="mb-1 text-sm text-stone-700">{p.name}</legend>}
              <div className="flex flex-wrap gap-2">
                {([["YES", "Coming"], ["NO", "Not coming"], ["MAYBE", "Not sure"]] as const).map(([k, label]) => <Chip key={k} selected={answers[p.id] === k} aria-label={`${p.name}: ${label}`} onClick={() => setAnswers({ ...answers, [p.id]: k })}>{label}</Chip>)}
              </div>
            </fieldset>
          ))}
          <div className="flex items-end gap-3">
            <Field label="People coming" className="w-32"><input className={inputCls} type="number" min={1} max={50} value={headcount} onChange={(e) => setHeadcount(e.target.value)} /></Field>
            <Button type="submit" variant="secondary" disabled={pending || !Object.keys(answers).length}>Save reply</Button>
          </div>
          <SaveError error={error} onRetry={retry} onDismiss={() => setError(null)} />
        </form>
      )}
      {data.messages.length > 0 && (
        <details>
          <summary className="min-h-10 cursor-pointer text-sm font-medium">Messages ({data.messages.length})</summary>
          <ul className="space-y-2">
            {data.messages.map((m) => (
              <li key={m.id} className={`rounded-xl p-3 text-sm ${m.mine ? "bg-stone-100" : "bg-brand-50"}`}>
                <div className="text-xs text-stone-500" suppressHydrationWarning>{m.mine ? "Sent to the guest" : "From the guest"}, {new Date(m.at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}</div>
                <p className="whitespace-pre-line break-words">{m.body}</p>
              </li>
            ))}
          </ul>
        </details>
      )}
      {toastNode}
    </Card>
  );
}

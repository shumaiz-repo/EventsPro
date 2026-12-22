"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Invitation } from "@/lib/services/rsvp";
import type { Preferences } from "@/lib/preferences";
import { api, useAction } from "./api";
import { SaveError } from "./Feedback";
import { QuestionFields } from "./QuestionFields";
import { Button, Card, Chip, Field, inputCls } from "./ui";

const ANSWERS = [["YES", "Yes"], ["NO", "No"], ["MAYBE", "Not sure"]] as const;
const SAID = { YES: "You said yes. We look forward to seeing you.", NO: "You said you cannot come. Thank you for letting us know.", MAYBE: "You said you are not sure yet." } as const;
const num = (v: number | null) => (v === null ? "" : String(v));

export function RsvpForm({ token, invitation: inv }: { token: string; invitation: Invitation }) {
  const router = useRouter();
  const { pending, error, setError, run, retry } = useAction();
  const [editing, setEditing] = useState(inv.guest.status === "PENDING");
  const [answers, setAnswers] = useState<Record<string, string>>(Object.fromEntries(inv.parts.filter((p) => p.answer !== "PENDING").map((p) => [p.id, p.answer])));
  const [c, setC] = useState({ headcount: num(inv.guest.headcount), gentsCount: num(inv.guest.gents), ladiesCount: num(inv.guest.ladies), kidsCount: num(inv.guest.kids) });
  const [split, setSplit] = useState(inv.guest.gents !== null);
  const [prefs, setPrefs] = useState<Preferences>(inv.guest.preferences);
  const [message, setMessage] = useState("");

  const coming = Object.values(answers).some((a) => a === "YES" || a === "MAYBE");
  const answered = inv.parts.every((p) => answers[p.id]);
  const total = (Number(c.gentsCount) || 0) + (Number(c.ladiesCount) || 0) + (Number(c.kidsCount) || 0);

  if (!editing) {
    return (
      <Card className="space-y-3 p-5">
        <p className="font-semibold">{SAID[inv.guest.status as keyof typeof SAID] ?? "Thank you. Your reply is saved."}</p>
        {inv.guest.headcount && <p className="text-stone-600">Number of people: {inv.guest.headcount}</p>}
        <Button variant="secondary" onClick={() => setEditing(true)}>Change my reply</Button>
      </Card>
    );
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void run(async () => {
          await api(`/api/rsvp/${encodeURIComponent(token)}`, {
            body: { answers, ...(split ? { ...c, headcount: null } : { headcount: c.headcount }), preferences: coming ? prefs : undefined, message },
          });
          setMessage("");
          setEditing(false);
          router.refresh();
          window.scrollTo({ top: 0 });
        });
      }}
    >
      <Card className="space-y-5 p-5">
        <h2 className="text-lg font-bold">Can you come?</h2>
        {inv.parts.map((p) => (
          <fieldset key={p.id}>
            {inv.parts.length > 1 && <legend className="mb-1 font-medium">{p.name}</legend>}
            <div className="flex flex-wrap gap-2">
              {ANSWERS.map(([k, label]) => <Chip key={k} selected={answers[p.id] === k} aria-label={`${p.name}: ${label}`} onClick={() => setAnswers((a) => ({ ...a, [p.id]: k }))}>{label}</Chip>)}
            </div>
          </fieldset>
        ))}

        {coming && (
          <>
            <div>
              {split ? (
                <div className="grid grid-cols-3 gap-2">
                  {([["Men", "gentsCount"], ["Women", "ladiesCount"], [`Children under ${inv.event.kidsAgeLimit}`, "kidsCount"]] as const).map(([label, k]) => (
                    <Field key={k} label={label} className="flex flex-col justify-end"><input className={inputCls} type="number" inputMode="numeric" min={0} max={50} value={c[k]} onChange={(e) => setC({ ...c, [k]: e.target.value })} /></Field>
                  ))}
                  {total > 0 && <p className="col-span-3 text-sm text-stone-600">{total} in total</p>}
                </div>
              ) : (
                <Field label="How many people, including you?" hint={inv.guest.invitedFor ? `This invitation is for up to ${inv.guest.invitedFor}.` : undefined}>
                  <input className={inputCls} type="number" inputMode="numeric" min={1} max={inv.guest.invitedFor ?? 50} value={c.headcount} onChange={(e) => setC({ ...c, headcount: e.target.value })} />
                </Field>
              )}
              <button type="button" className="mt-1 min-h-10 text-sm font-medium text-brand-700" onClick={() => setSplit(!split)}>{split ? "Enter one number instead" : "Tell us men, women and children"}</button>
            </div>
            {(inv.questions.length > 0 || inv.custom.length > 0) && (
              <div className="space-y-3 border-t border-stone-200 pt-4">
                <div>
                  <h3 className="font-semibold">What can we do for you?</h3>
                  <p className="text-sm text-stone-600">Answer only what matters to you.</p>
                </div>
                <QuestionFields forGuest keys={inv.questions} custom={inv.custom} value={prefs} onChange={setPrefs} />
              </div>
            )}
          </>
        )}

        {inv.canMessage && answered && (
          <Field label={coming ? "Message for the host" : "Send your greetings"}>
            <textarea className={inputCls} rows={3} maxLength={1000} value={message} onChange={(e) => setMessage(e.target.value)} />
          </Field>
        )}
        <SaveError error={error} onRetry={retry} onDismiss={() => setError(null)} />
        <Button type="submit" className="w-full" disabled={pending || !answered}>{pending ? "Sending…" : "Send reply"}</Button>
      </Card>
    </form>
  );
}

/** Saves the greeting with the event first. Sending it on WhatsApp as well is up to the guest. */
export function GreetingForm({ token, hostName, hostDigits, guestName }: { token: string; hostName: string; hostDigits: string | null; guestName: string }) {
  const { pending, error, setError, run, retry } = useAction();
  const [text, setText] = useState("");
  const [sent, setSent] = useState<string | null>(null);
  return (
    <Card className="space-y-3 p-5">
      <h2 className="font-semibold">Send a message</h2>
      {sent ? (
        <>
          <p className="text-stone-700">Thank you. {hostName} will see your message.</p>
          <div className="flex flex-wrap gap-2">
            {hostDigits && (
              <a className="inline-flex min-h-11 items-center rounded-xl border border-stone-300 px-4 text-sm font-semibold" target="_blank" rel="noreferrer" href={`https://wa.me/${hostDigits}?text=${encodeURIComponent(`${sent}\n\n${guestName}`)}`}>
                Send it on WhatsApp too
              </a>
            )}
            <Button variant="ghost" onClick={() => { setSent(null); setText(""); }}>Write another</Button>
          </div>
        </>
      ) : (
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            void run(async () => {
              await api(`/api/rsvp/${encodeURIComponent(token)}/message`, { body: { message: text } });
              setSent(text);
            });
          }}
        >
          <SaveError error={error} onRetry={retry} onDismiss={() => setError(null)} />
          <textarea aria-label="Your message" className={inputCls} rows={3} maxLength={1000} required value={text} onChange={(e) => setText(e.target.value)} />
          <Button type="submit" variant="secondary" disabled={pending || !text.trim()}>{pending ? "Sending…" : "Send message"}</Button>
        </form>
      )}
    </Card>
  );
}

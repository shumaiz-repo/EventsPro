"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Copy, MessageCircle, UserMinus, UserPlus } from "lucide-react";
import type { HelpersDto } from "@/lib/services/helper-invites";
import { api, useAction } from "./api";
import { SaveError, useToast } from "./Feedback";
import { PhoneField } from "./PhoneInput";
import { Badge, Button, Card, Field, inputCls } from "./ui";

const STATE = {
  INVITED: ["Not signed in yet", "stone"],
  PENDING: ["Waiting for approval", "amber"],
  JOINED: ["Joined", "green"],
  REMOVED: ["Removed", "red"],
} as const;

/** Invite people by mobile number. They sign in with WhatsApp, without an email. */
export function HelperManager({ functionId, data }: { functionId: string; data: HelpersDto }) {
  const router = useRouter();
  const { pending, error, setError, run, retry } = useAction();
  const { toast, toastNode } = useToast();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");

  const setRemoved = (id: string, removed: boolean) =>
    run(async () => {
      await api(`/api/helpers/${id}?functionId=${functionId}`, { method: "PATCH", body: { removed } });
      router.refresh();
    });

  return (
    <div className="space-y-4">
      <SaveError error={error} onRetry={retry} onDismiss={() => setError(null)} />
      <Card>
        <h2 className="font-semibold">Invite a helper by mobile number</h2>
        <p className="mb-3 mt-1 text-sm text-stone-600">For people who do not use email. They open their personal link, send one WhatsApp message, and can then add guests. They cannot see the other guests unless the organiser allows it.</p>
        {data.ready ? (
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              void run(async () => {
                await api(`/api/helpers?functionId=${functionId}`, { body: { name, phone } });
                toast("Helper added. Now send the link.");
                setName("");
                setPhone("");
                router.refresh();
              });
            }}
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Name" required><input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} required minLength={2} maxLength={80} autoComplete="off" /></Field>
              <PhoneField label="WhatsApp number" value={phone} onChange={setPhone} defaultCountryCode={data.defaultCountryCode} required />
            </div>
            <Button type="submit" disabled={pending}><UserPlus className="size-4" /> Add helper</Button>
          </form>
        ) : (
          <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
            {data.isOrganiser ? "First connect a WhatsApp sender in the WhatsApp tab of Settings." : "The organiser must connect a WhatsApp sender for this event first."}
          </p>
        )}
      </Card>

      {data.helpers.map((h) => {
        const [label, tone] = STATE[h.state];
        return (
          <Card key={h.id} className="space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="break-words font-semibold">{h.name}</div>
                <div className="text-sm text-stone-500">{h.phone}{h.state !== "INVITED" && ` · ${h.guestsAdded} guests added`}</div>
              </div>
              <Badge tone={tone}>{label}</Badge>
            </div>
            <div className="flex flex-wrap gap-2">
              {h.state !== "REMOVED" && (
                <>
                  <a href={h.shareUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-stone-300 bg-white px-4 text-sm font-semibold hover:bg-stone-100"><MessageCircle className="size-4" /> Send link on WhatsApp</a>
                  <Button variant="secondary" onClick={() => void navigator.clipboard.writeText(h.url).then(() => toast("Link copied"), () => toast("Could not copy the link"))}><Copy className="size-4" /> Copy link</Button>
                </>
              )}
              {h.canChange && (h.state === "REMOVED" ? (
                <Button variant="secondary" disabled={pending} onClick={() => void setRemoved(h.id, false)}>Let back in</Button>
              ) : (
                <Button variant="ghost" disabled={pending} onClick={() => confirm(`Remove ${h.name}? They can no longer open this event. The guests they added stay.`) && void setRemoved(h.id, true)}><UserMinus className="size-4" /> Remove</Button>
              ))}
            </div>
          </Card>
        );
      })}
      {data.helpers.length > 0 && <p className="text-sm text-stone-500">The link opens in your own WhatsApp, and you press Send. When the helper writes to the event's WhatsApp number, they get one answer with a button to the guest list. A link works only with the number you entered.</p>}
      {toastNode}
    </div>
  );
}

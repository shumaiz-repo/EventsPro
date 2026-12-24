"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Star } from "lucide-react";
import { ARRANGE_KEYS, arrangementLabel } from "@/lib/preferences";
import type { ArrangementDto } from "@/lib/services/care";
import { api, useAction } from "./api";
import { SaveError, useToast } from "./Feedback";
import { Badge, Button, Card, Chip, Field, inputCls } from "./ui";

const STATUS = { NEW: "To do", IN_PROGRESS: "In progress", ARRANGED: "Arranged", CANCELLED: "Not needed" } as const;
type Opt = { id: string; name: string };

export function CareBoard({ functionId, me, isManager, items, members, special }: {
  functionId: string;
  me: string;
  isManager: boolean;
  items: ArrangementDto[];
  members: { id: string; displayName: string }[];
  special: Opt[];
}) {
  const [show, setShow] = useState<"OPEN" | "MINE" | "ALL">("OPEN");
  const shown = items.filter((a) => (show === "ALL" ? true : show === "MINE" ? a.assignee?.id === me : a.changed || a.status === "NEW" || a.status === "IN_PROGRESS"));
  const groups = [...new Map(shown.map((a) => [a.guest.id, a.guest])).values()];
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {([["OPEN", "Still to arrange"], ["MINE", "Given to me"], ["ALL", "All"]] as const).map(([k, label]) => <Chip key={k} selected={show === k} onClick={() => setShow(k)}>{label}</Chip>)}
      </div>
      {isManager && <AddTask functionId={functionId} special={special} />}
      {groups.length === 0 && (
        <Card className="py-8 text-center">
          <p className="font-semibold">Nothing to arrange here</p>
          <p className="mx-auto mt-1 max-w-md text-sm text-stone-600">When a guest asks for a hotel, a pickup or step-free access, it shows up here{isManager ? ", and you can give it to anyone on the team" : " once it is given to you"}.</p>
        </Card>
      )}
      {groups.map((g) => (
        <Card key={g.id} className="space-y-4">
          <div>
            <div className="flex items-center gap-1 font-semibold">
              {g.canOpen ? <Link className="hover:underline" href={`/f/${functionId}/guests/${g.id}`}>{g.name}</Link> : g.name}
              {g.isSpecial && <Star aria-label="Special guest" className="size-4 fill-gold-500 text-gold-500" />}
            </div>
            <div className="text-sm text-stone-600">{g.people} people{g.phone && <>, <a className="font-medium text-brand-700" href={`tel:${g.phoneE164}`}>{g.phone}</a></>}{g.whatsappE164 && <>, <a className="font-medium text-brand-700" href={`https://wa.me/${g.whatsappE164.slice(1)}`} target="_blank" rel="noreferrer">WhatsApp {g.whatsapp}</a></>}{g.rsvpStatus === "PENDING" && ", no reply yet"}{g.rsvpStatus === "NO" && ", not coming"}</div>
          </div>
          {shown.filter((a) => a.guest.id === g.id).map((a) => <Task key={`${a.id}-${a.status}-${a.changed}`} functionId={functionId} a={a} members={members} isManager={isManager} />)}
        </Card>
      ))}
    </div>
  );
}

function Task({ functionId, a, members, isManager }: { functionId: string; a: ArrangementDto; members: { id: string; displayName: string }[]; isManager: boolean }) {
  const router = useRouter();
  const { pending, error, setError, run, retry } = useAction();
  const { toast, toastNode } = useToast();
  const [v, setV] = useState({ note: a.note, guestNote: a.guestNote });
  const save = (body: object) =>
    run(async () => {
      await api(`/api/arrangements/${a.id}?functionId=${functionId}`, { method: "PATCH", body });
      toast("Saved");
      router.refresh();
    });
  return (
    <div className="space-y-3 border-t border-stone-100 pt-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-medium">{a.label} {a.changed && <Badge tone="amber">Changed by the guest</Badge>}</h2>
        <select aria-label={`Status of ${a.label}`} className={`${inputCls} w-auto!`} value={a.status} disabled={pending} onChange={(e) => void save({ status: e.target.value })}>
          {Object.entries(STATUS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
        </select>
      </div>
      {a.changed && <Button variant="secondary" disabled={pending} onClick={() => void save({ status: a.status })}>I have seen the change</Button>}
      {a.details && <p className="text-sm text-stone-700">{a.details}</p>}
      <SaveError error={error} onRetry={retry} onDismiss={() => setError(null)} />
      {isManager ? (
        <Field label="Who takes care of it">
          <select className={inputCls} value={a.assignee?.id ?? ""} disabled={pending} onChange={(e) => void save({ assigneeId: e.target.value || null })}>
            <option value="">Nobody yet</option>
            {members.map((m) => <option key={m.id} value={m.id}>{m.displayName}</option>)}
          </select>
        </Field>
      ) : a.assignee && <p className="text-sm text-stone-600">Taken care of by {a.assignee.displayName}</p>}
      <Field label="Notes for the team"><textarea className={inputCls} rows={2} maxLength={1000} value={v.note} onChange={(e) => setV({ ...v, note: e.target.value })} /></Field>
      <Field label="What the guest sees" hint="Such as the hotel name and booking number, or the driver's name and phone. Shown on their invitation."><textarea className={inputCls} rows={2} maxLength={1000} value={v.guestNote} onChange={(e) => setV({ ...v, guestNote: e.target.value })} /></Field>
      {(v.note !== a.note || v.guestNote !== a.guestNote) && <Button disabled={pending} onClick={() => void save(v)}>Save notes</Button>}
      {toastNode}
    </div>
  );
}

function AddTask({ functionId, special }: { functionId: string; special: Opt[] }) {
  const router = useRouter();
  const { pending, error, setError, run, retry } = useAction();
  const [guestId, setGuestId] = useState("");
  const [type, setType] = useState("hotel");
  if (!special.length) return <p className="text-sm text-stone-600">To add something yourself, first mark a guest as special on their page.</p>;
  return (
    <Card>
      <form className="grid items-end gap-3 sm:grid-cols-[1fr_1fr_auto]" onSubmit={(e) => { e.preventDefault(); void run(async () => { await api(`/api/arrangements?functionId=${functionId}`, { body: { guestId, type } }); setGuestId(""); router.refresh(); }); }}>
        <Field label="Special guest"><select className={inputCls} required value={guestId} onChange={(e) => setGuestId(e.target.value)}><option value="">Choose</option>{special.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select></Field>
        <Field label="What to arrange"><select className={inputCls} value={type} onChange={(e) => setType(e.target.value)}>{[...ARRANGE_KEYS, "OTHER"].map((k) => <option key={k} value={k}>{arrangementLabel(k)}</option>)}</select></Field>
        <Button type="submit" variant="secondary" disabled={pending}>Add</Button>
      </form>
      <SaveError error={error} onRetry={retry} onDismiss={() => setError(null)} />
    </Card>
  );
}

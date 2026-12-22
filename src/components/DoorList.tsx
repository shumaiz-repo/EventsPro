"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Star } from "lucide-react";
import type { DoorView } from "@/lib/services/checkin";
import { api, ApiFailure, useAction } from "./api";
import { SaveError, useToast } from "./Feedback";
import { Button, Card, Field, inputCls } from "./ui";

export function DoorList({ functionId, view, q, pass }: { functionId: string; view: DoorView; q: string; pass: string | null }) {
  const router = useRouter();
  const [text, setText] = useState(q);
  const go = (p: { part?: string; q?: string; pass?: string | null }) => {
    const sp = new URLSearchParams({ part: p.part ?? view.part.id });
    if (p.q) sp.set("q", p.q);
    if (p.pass) sp.set("pass", p.pass);
    router.replace(`/f/${functionId}/door?${sp}`);
  };
  return (
    <div className="space-y-4">
      <Card className="space-y-3">
        <div className="flex items-end justify-between gap-3">
          <Field label="Checking in for" className="min-w-0 flex-1">
            <select className={inputCls} value={view.part.id} onChange={(e) => go({ part: e.target.value, q: text, pass })}>
              {view.parts.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </Field>
          <div className="text-right"><div className="text-2xl font-bold tabular-nums">{view.inside}</div><div className="text-xs text-stone-500">people inside</div></div>
        </div>
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); go({ q: text.trim() }); }}>
          <input aria-label="Find a guest" className={inputCls} placeholder="Name or phone number" value={text} onChange={(e) => setText(e.target.value)} />
          <Button type="submit" variant="secondary">Find</Button>
        </form>
        <p className="text-sm text-stone-600">Or point this phone&apos;s camera at the guest&apos;s entry pass and open the link.</p>
      </Card>
      {(q || pass) && view.guests.length === 0 && <Card className="text-center text-stone-700">{pass ? "This pass is not on this event's list." : "No guest found."}</Card>}
      {view.guests.map((g) => <DoorGuest key={`${g.id}-${g.inside}`} functionId={functionId} partId={view.part.id} g={g} />)}
    </div>
  );
}

function DoorGuest({ functionId, partId, g }: { functionId: string; partId: string; g: DoorView["guests"][number] }) {
  const router = useRouter();
  const { pending, error, setError, run, retry } = useAction();
  const { toast, toastNode } = useToast();
  const [count, setCount] = useState(String(Math.max(1, g.expected - g.inside)));
  const [over, setOver] = useState<string | null>(null);

  const enter = (force: boolean) =>
    run(async () => {
      try {
        await api(`/api/check-in?functionId=${functionId}`, { body: { guestId: g.id, subFunctionId: partId, count, force } });
      } catch (e) {
        if (e instanceof ApiFailure && e.code === "OVER_EXPECTED") return setOver(e.message);
        throw e;
      }
      setOver(null);
      toast(`${g.name}: ${count} in`);
      router.refresh();
    });

  return (
    <Card className="space-y-3">
      <div>
        <h2 className="text-lg font-semibold">{g.name}{g.isSpecial && <Star aria-label="Special guest" className="ml-1 inline size-5 fill-gold-500 text-gold-500" />}</h2>
        <p className="text-stone-600">{g.inside} of {g.expected} inside</p>
        {g.warning && <p className="mt-1 font-medium text-amber-800">{g.warning}</p>}
      </div>
      <SaveError error={error} onRetry={retry} onDismiss={() => setError(null)} />
      {over ? (
        <div role="alertdialog" className="space-y-2 rounded-xl bg-amber-50 p-3 text-amber-900">
          <p className="font-medium">{over}</p>
          <div className="flex flex-wrap gap-2"><Button disabled={pending} onClick={() => void enter(true)}>Let {count} in anyway</Button><Button variant="ghost" onClick={() => setOver(null)}>Cancel</Button></div>
        </div>
      ) : (
        <div className="flex items-end gap-2">
          <Field label="People" className="w-24"><input className={inputCls} type="number" inputMode="numeric" min={1} max={50} value={count} onChange={(e) => setCount(e.target.value)} /></Field>
          <Button className="flex-1" disabled={pending} onClick={() => void enter(false)}>Check in</Button>
          {g.lastCheckInId && (
            <Button variant="ghost" disabled={pending} onClick={() => void run(async () => { await api(`/api/check-in/${g.lastCheckInId}?functionId=${functionId}`, { method: "DELETE" }); toast("Last check-in undone"); router.refresh(); })}>Undo</Button>
          )}
        </div>
      )}
      {toastNode}
    </Card>
  );
}

"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowDown, ArrowUp, Plus, Star, Trash2 } from "lucide-react";
import { api, useAction } from "../api";
import { SaveError, useToast } from "../Feedback";
import { Badge, Button, Card, Field, inputCls } from "../ui";

interface Sub {
  id: string;
  name: string;
  isMain: boolean;
  date: string;
  startTime: string;
  venueName: string;
  venueAddress: string;
  mapUrl: string;
  notes: string;
  sortOrder: number;
}

export function SubFunctionSettings({ functionId, items, max }: { functionId: string; items: Sub[]; max: number }) {
  const router = useRouter();
  const { pending, error, setError, run, retry } = useAction();
  const { toast, toastNode } = useToast();
  const [newName, setNewName] = useState("");
  const url = (id?: string) => `/api/sub-functions${id ? `/${id}` : ""}?functionId=${functionId}`;

  const act = (fn: () => Promise<unknown>, msg: string) =>
    run(async () => {
      await fn();
      toast(msg);
      router.refresh();
    });

  const move = (i: number, dir: -1 | 1) => {
    const a = items[i];
    const b = items[i + dir];
    if (!b) return;
    void act(async () => {
      await api(url(a.id), { method: "PATCH", body: { sortOrder: b.sortOrder === a.sortOrder ? i + dir : b.sortOrder } });
      await api(url(b.id), { method: "PATCH", body: { sortOrder: b.sortOrder === a.sortOrder ? i : a.sortOrder } });
    }, "Order saved");
  };

  return (
    <div className="space-y-3">
      <SaveError error={error} onRetry={retry} onDismiss={() => setError(null)} />
      <p className="text-sm text-stone-600">
        {items.length} of {max} sub-functions. Exactly one is Main ★ — new guests are invited to it by default.
      </p>
      {items.map((s, i) => (
        <SubRow
          key={`${s.id}-${s.sortOrder}-${s.isMain}`}
          sub={s}
          first={i === 0}
          last={i === items.length - 1}
          pending={pending}
          onSave={(body) => act(() => api(url(s.id), { method: "PATCH", body }), "Saved")}
          onMain={() => act(() => api(url(s.id), { method: "PATCH", body: { isMain: true } }), `${s.name} is now Main`)}
          onDelete={() => confirm(`Delete ${s.name}? Guests stay, but lose this invitation.`) && act(() => api(url(s.id), { method: "DELETE" }), "Deleted")}
          onMove={(d) => move(i, d)}
        />
      ))}
      {items.length < max && (
        <Card className="flex gap-2">
          <input className={inputCls} placeholder="New sub-function, e.g. Dinner" value={newName} onChange={(e) => setNewName(e.target.value)} maxLength={120} />
          <Button
            disabled={pending || !newName.trim()}
            onClick={() => void act(async () => { await api(url(), { body: { name: newName } }); setNewName(""); }, "Sub-function added")}
          >
            <Plus className="size-4" /> Add
          </Button>
        </Card>
      )}
      {toastNode}
    </div>
  );
}

function SubRow({
  sub, first, last, pending, onSave, onMain, onDelete, onMove,
}: {
  sub: Sub;
  first: boolean;
  last: boolean;
  pending: boolean;
  onSave: (body: object) => void;
  onMain: () => void;
  onDelete: () => void;
  onMove: (d: -1 | 1) => void;
}) {
  const [v, setV] = useState(sub);
  const [open, setOpen] = useState(false);
  const set = (k: keyof Sub) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setV({ ...v, [k]: e.target.value });

  return (
    <Card className="space-y-3">
      <div className="flex items-center gap-2">
        <button className="min-w-0 flex-1 text-left" onClick={() => setOpen(!open)}>
          <span className="font-semibold">{sub.name}</span> {sub.isMain && <Badge tone="green"><Star className="size-3" /> Main</Badge>}
          <div className="text-xs text-stone-500">{[sub.date, sub.startTime, sub.venueName].filter(Boolean).join(" · ") || "Tap to add date and venue"}</div>
        </button>
        <button aria-label="Move up" disabled={first || pending} onClick={() => onMove(-1)} className="p-2 text-stone-500 disabled:opacity-30"><ArrowUp className="size-4" /></button>
        <button aria-label="Move down" disabled={last || pending} onClick={() => onMove(1)} className="p-2 text-stone-500 disabled:opacity-30"><ArrowDown className="size-4" /></button>
      </div>
      {open && (
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); onSave({ name: v.name, date: v.date, startTime: v.startTime, venueName: v.venueName, venueAddress: v.venueAddress, mapUrl: v.mapUrl, notes: v.notes }); }}>
          <Field label="Name" required><input className={inputCls} value={v.name} onChange={set("name")} required /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Date"><input type="date" className={inputCls} value={v.date} onChange={set("date")} /></Field>
            <Field label="Start time"><input type="time" className={inputCls} value={v.startTime} onChange={set("startTime")} /></Field>
          </div>
          <Field label="Venue name"><input className={inputCls} value={v.venueName} onChange={set("venueName")} /></Field>
          <Field label="Venue address"><input className={inputCls} value={v.venueAddress} onChange={set("venueAddress")} /></Field>
          <Field label="Google Maps link"><input type="url" className={inputCls} value={v.mapUrl} onChange={set("mapUrl")} placeholder="https://maps.app.goo.gl/…" /></Field>
          <Field label="Notes" hint="e.g. Mahallu / Auditorium, Lunch"><input className={inputCls} value={v.notes} onChange={set("notes")} /></Field>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={pending}>Save</Button>
            {!sub.isMain && <Button type="button" variant="secondary" disabled={pending} onClick={onMain}><Star className="size-4" /> Make Main</Button>}
            {!sub.isMain && <Button type="button" variant="ghost" disabled={pending} onClick={onDelete}><Trash2 className="size-4" /> Delete</Button>}
          </div>
        </form>
      )}
    </Card>
  );
}

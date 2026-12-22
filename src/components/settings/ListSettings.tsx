"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Eye, EyeOff, Merge, Plus } from "lucide-react";
import { api, useAction } from "../api";
import { SaveError, useToast } from "../Feedback";
import { Badge, Button, Card, Field, inputCls } from "../ui";

export function CategorySettings({ functionId, categories }: { functionId: string; categories: { id: string; name: string; guestCount: number }[] }) {
  const router = useRouter();
  const { pending, error, setError, run, retry } = useAction();
  const { toast, toastNode } = useToast();
  const [sources, setSources] = useState<Set<string>>(new Set());
  const [target, setTarget] = useState("");

  const merge = () =>
    run(async () => {
      const r = await api<{ merged: number; guestsMoved: number }>(`/api/categories/merge?functionId=${functionId}`, { body: { sourceIds: [...sources], targetId: target } });
      toast(`Merged ${r.merged} categories, moved ${r.guestsMoved} guests`);
      setSources(new Set());
      setTarget("");
      router.refresh();
    });

  return (
    <div className="space-y-3">
      <SaveError error={error} onRetry={retry} onDismiss={() => setError(null)} />
      <p className="text-sm text-stone-600">Categories are shared by everyone in this function. Members add new ones from the Add guest form. To merge duplicates, tick them and choose the one to keep.</p>
      <Card className="p-0">
        <ul className="divide-y divide-stone-100">
          {categories.map((c) => (
            <li key={c.id} className="flex min-h-12 items-center gap-3 px-4">
              <input type="checkbox" className="size-5" aria-label={`Merge ${c.name}`} checked={sources.has(c.id)} disabled={c.id === target}
                onChange={(e) => setSources((s) => { const n = new Set(s); if (e.target.checked) n.add(c.id); else n.delete(c.id); return n; })} />
              <span className="flex-1">{c.name}</span>
              <Badge>{c.guestCount} guests</Badge>
            </li>
          ))}
        </ul>
      </Card>
      {sources.size > 0 && (
        <Card className="space-y-3">
          <Field label={`Merge ${sources.size} selected into`}>
            <select className={inputCls} value={target} onChange={(e) => setTarget(e.target.value)}>
              <option value="">Choose the category to keep</option>
              {categories.filter((c) => !sources.has(c.id)).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </Field>
          <Button disabled={!target || pending} onClick={() => void merge()}><Merge className="size-4" /> Merge</Button>
        </Card>
      )}
      {toastNode}
    </div>
  );
}

export function LocationSettings({ functionId, locations }: { functionId: string; locations: { id: string; name: string; isHidden: boolean }[] }) {
  const router = useRouter();
  const { pending, error, setError, run, retry } = useAction();
  const [name, setName] = useState("");
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);
  const act = (fn: () => Promise<unknown>) => run(async () => { await fn(); router.refresh(); });

  return (
    <div className="space-y-3">
      <SaveError error={error} onRetry={retry} onDismiss={() => setError(null)} />
      <Card className="p-0">
        <ul className="divide-y divide-stone-100">
          {locations.map((l) => (
            <li key={l.id} className="flex min-h-12 items-center gap-2 px-4 py-1">
              {editing?.id === l.id ? (
                <form className="flex flex-1 gap-2" onSubmit={(e) => { e.preventDefault(); void act(async () => { await api(`/api/locations/${l.id}?functionId=${functionId}`, { method: "PATCH", body: { name: editing.name } }); setEditing(null); }); }}>
                  <input className={inputCls} value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} autoFocus />
                  <Button type="submit" disabled={pending}>Save</Button>
                </form>
              ) : (
                <button className={`flex-1 text-left ${l.isHidden ? "text-stone-400 line-through" : ""}`} onClick={() => setEditing({ id: l.id, name: l.name })}>{l.name}</button>
              )}
              <button aria-label={l.isHidden ? "Show" : "Hide"} className="p-2 text-stone-500" disabled={pending}
                onClick={() => void act(() => api(`/api/locations/${l.id}?functionId=${functionId}`, { method: "PATCH", body: { isHidden: !l.isHidden } }))}>
                {l.isHidden ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              </button>
            </li>
          ))}
        </ul>
      </Card>
      <Card className="flex gap-2">
        <input className={inputCls} placeholder="Add a location, e.g. Muscat" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
        <Button disabled={!name.trim() || pending} onClick={() => void act(async () => { await api(`/api/locations?functionId=${functionId}`, { body: { name } }); setName(""); })}>
          <Plus className="size-4" /> Add
        </Button>
      </Card>
      <p className="text-xs text-stone-500">Tap a name to rename it. Hidden locations stay on existing guests but are not offered for new ones.</p>
    </div>
  );
}

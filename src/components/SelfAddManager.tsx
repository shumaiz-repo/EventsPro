"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Copy, Link2, Share2 } from "lucide-react";
import type { SelfAddLinkDto, WaitingDto } from "@/lib/services/requests";
import { api, useAction } from "./api";
import { SaveError, useToast } from "./Feedback";
import { ReviewList, newRow, type EventLists } from "./ReviewList";
import { Badge, Button, Card, Chip, Field, inputCls } from "./ui";

export function SelfAddManager({ lists, functionName, links, waiting }: { lists: EventLists; functionName: string; links: SelfAddLinkDto[]; waiting: WaitingDto[] }) {
  const router = useRouter();
  const { toast, toastNode } = useToast();
  const { pending, error, setError, run, retry } = useAction();
  const main = lists.subFunctions.find((s) => s.isMain) ?? lists.subFunctions[0];
  const [label, setLabel] = useState("");
  const [subIds, setSubIds] = useState<string[]>(main ? [main.id] : []);
  const [categoryId, setCategoryId] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [rows, setRows] = useState(() =>
    waiting.map((w) =>
      newRow(lists, {
        name: w.name,
        phone: w.phone,
        headcount: String(w.headcount),
        gents: w.gents === null ? "" : String(w.gents),
        ladies: w.ladies === null ? "" : String(w.ladies),
        kids: w.kids === null ? "" : String(w.kids),
        notes: w.notes,
        location: w.location,
        category: w.category,
        subIds: w.subFunctionIds,
        requestIds: [w.id],
      }),
    ),
  );

  const copy = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      toast("Link copied");
    } catch {
      toast("Press and hold the link to copy it");
    }
  };
  const share = async (url: string) => {
    if (navigator.share) await navigator.share({ title: functionName, text: `${functionName}: please add your family's details here`, url }).catch(() => {});
    else await copy(url);
  };

  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Waiting for you ({rows.length})</h2>
        {rows.length === 0 ? (
          <Card className="text-sm text-stone-600">No one is waiting. When a family fills in the form, they appear here for you to check.</Card>
        ) : (
          <ReviewList
            lists={lists}
            rows={rows}
            setRows={setRows}
            source="REQUESTS"
            removeLabel="Don't add"
            onRemove={async (r) => {
              if (!confirm(`Don't add ${r.name}? They are removed from this waiting list.`)) return false;
              await api(`/api/guest-requests/dismiss?functionId=${lists.functionId}`, { body: { ids: r.requestIds } });
              router.refresh();
              return true;
            }}
            onSaved={(n) => toast(`${n} added to the guest list`)}
          />
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Links</h2>
        <SaveError error={error} onRetry={retry} onDismiss={() => setError(null)} />
        {links.map((l) => (
          <Card key={l.id} className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold">{l.label || "Add-yourself link"}</span>
              {l.state === "OPEN" ? <Badge tone="green">Open</Badge> : <Badge tone="red">{l.state === "CLOSED" ? "Closed" : "Expired"}</Badge>}
              <span className="text-sm text-stone-500">{l.received} received</span>
            </div>
            <p className="text-sm text-stone-600">{lists.subFunctions.filter((s) => l.subFunctionIds.includes(s.id)).map((s) => s.name).join(", ")}</p>
            <div className="break-all rounded-lg bg-stone-100 p-2 font-mono text-xs">{l.url}</div>
            <div className="flex flex-wrap gap-2">
              {l.state === "OPEN" && (
                <>
                  <Button onClick={() => void share(l.url)}><Share2 className="size-4" /> Share</Button>
                  <Button variant="secondary" onClick={() => void copy(l.url)}><Copy className="size-4" /> Copy</Button>
                </>
              )}
              {l.state !== "EXPIRED" && (
                <Button variant="ghost" disabled={pending} onClick={() => void run(async () => {
                  await api(`/api/self-add-links/${l.id}?functionId=${lists.functionId}`, { method: "PATCH", body: { revoked: l.state === "OPEN" } });
                  router.refresh();
                })}>{l.state === "OPEN" ? "Close link" : "Open again"}</Button>
              )}
            </div>
          </Card>
        ))}

        <Card>
          <form className="space-y-4" onSubmit={(e) => {
            e.preventDefault();
            void run(async () => {
              await api(`/api/self-add-links?functionId=${lists.functionId}`, { body: { label, subFunctionIds: subIds, categoryId, expiresAt } });
              setLabel("");
              toast("Link created");
              router.refresh();
            });
          }}>
            <h3 className="font-semibold">New link</h3>
            <Field label="Who is it for?"><input className={inputCls} placeholder="Father's family group" value={label} onChange={(e) => setLabel(e.target.value)} maxLength={80} /></Field>
            <div>
              <span className="mb-1 block text-sm font-medium text-stone-700">Invited to</span>
              <div className="flex flex-wrap gap-2">
                {lists.subFunctions.map((s) => <Chip key={s.id} selected={subIds.includes(s.id)} onClick={() => setSubIds((x) => (x.includes(s.id) ? x.filter((i) => i !== s.id) : [...x, s.id]))}>{s.name}{s.isMain && " ★"}</Chip>)}
              </div>
              <p className="mt-1 text-xs text-stone-500">Families don&apos;t see this. You can change it for each one before adding them.</p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Category">
                <select className={inputCls} value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                  <option value="">Not set</option>
                  {lists.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </Field>
              <Field label="Stop accepting on"><input type="date" className={inputCls} value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} /></Field>
            </div>
            <Button type="submit" disabled={pending || !subIds.length}><Link2 className="size-4" /> Create link</Button>
          </form>
        </Card>
      </section>
      {toastNode}
    </div>
  );
}

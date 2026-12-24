"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Copy, MessageCircle, Send, Star } from "lucide-react";
import { INVITE_LABEL } from "@/lib/invite-status";
import type { InviteFilters, InviteRow } from "@/lib/services/invitations";
import type { MessageKind } from "@/lib/validation";
import { api, ApiFailure } from "./api";
import { useToast } from "./Feedback";
import { MarkInvitedButton } from "./InvitedCard";
import { Badge, Button, Card, cn, inputCls } from "./ui";

const SHOW = [["ALL", "Everyone"], ["NOT_INVITED", "Not invited"], ["NO_REPLY", "No reply"], ["YES", "Coming"], ["MAYBE", "Not sure"], ["NO", "Not coming"]] as const;
const ACTION: Record<MessageKind, string> = { INVITE: "Invite", REMINDER: "Remind", PASS: "Send pass" };

export function RsvpBadge({ status }: { status: string }) {
  if (status === "YES") return <Badge tone="green">Coming</Badge>;
  if (status === "NO") return <Badge tone="red">Not coming</Badge>;
  if (status === "MAYBE") return <Badge tone="amber">Not sure</Badge>;
  return null;
}

export function InviteList({ functionId, list, filters, canBulk }: {
  functionId: string;
  list: { total: number; pages: number; guests: InviteRow[] };
  filters: InviteFilters;
  /** A manager with a connected sender. */
  canBulk: boolean;
}) {
  const router = useRouter();
  const { toast, toastNode } = useToast();
  const [q, setQ] = useState(filters.q ?? "");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [kind, setKind] = useState<MessageKind>("INVITE");
  const [agreed, setAgreed] = useState(false);
  const [again, setAgain] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [problems, setProblems] = useState<string[]>([]);

  const go = (p: Partial<InviteFilters>) => {
    const f = { ...filters, page: 1, ...p };
    const sp = new URLSearchParams({ show: f.show });
    if (f.q) sp.set("q", f.q);
    if (f.page > 1) sp.set("page", String(f.page));
    router.replace(`/f/${functionId}/invitations?${sp}`, { scroll: false });
  };
  const toggle = (id: string) => setPicked((s) => {
    const n = new Set(s);
    if (!n.delete(id)) n.add(id);
    return n;
  });

  const shared = (g: InviteRow) => {
    // The link itself opens WhatsApp. This only notes it, and must not hold it up.
    void fetch(`/api/invitations/shared?functionId=${functionId}`, { method: "POST", keepalive: true, headers: { "content-type": "application/json" }, body: JSON.stringify({ guestId: g.id, kind: g.kind }) })
      .then(() => router.refresh())
      .catch(() => {});
  };

  const send = async () => {
    const ids = [...picked];
    const bad: string[] = [];
    let sent = 0;
    setProblems([]);
    try {
      for (let i = 0; i < ids.length; i += 25) {
        setProgress(`Sending ${Math.min(i + 25, ids.length)} of ${ids.length}`);
        const r = await api<{ results: { name: string; result: string; reason?: string }[] }>(`/api/invitations/send?functionId=${functionId}`, { body: { guestIds: ids.slice(i, i + 25), kind, again, agreed } });
        for (const x of r.results) {
          if (x.result === "SENT") sent++;
          else bad.push(`${x.name}: ${x.reason}`);
        }
      }
      setPicked(new Set());
      setAgain(false);
    } catch (e) {
      bad.push(e instanceof ApiFailure ? e.message : "Sending stopped. Try again.");
    }
    setProgress(null);
    setProblems(bad);
    toast(`${sent} sent`);
    router.refresh();
  };

  return (
    <div className="space-y-3">
      <Card className="space-y-3 p-3">
        <form onSubmit={(e) => { e.preventDefault(); go({ q: q.trim() || undefined }); }}>
          <input aria-label="Find a guest" className={inputCls} placeholder="Find by name or phone, then press Enter" value={q} onChange={(e) => setQ(e.target.value)} />
        </form>
        <div className="-mx-3 flex gap-1 overflow-x-auto px-3">
          {SHOW.map(([k, label]) => (
            <button key={k} type="button" aria-pressed={filters.show === k} onClick={() => go({ show: k })} className={cn("min-h-10 shrink-0 rounded-full px-3 text-sm font-medium", filters.show === k ? "bg-brand-50 text-brand-800" : "text-stone-600")}>{label}</button>
          ))}
        </div>
      </Card>

      {canBulk && (
        <Card className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" onClick={() => setPicked(picked.size === list.guests.length ? new Set() : new Set(list.guests.map((g) => g.id)))}>{picked.size === list.guests.length && picked.size > 0 ? "Clear" : "Select this page"}</Button>
            <select aria-label="Message to send" className={`${inputCls} w-auto!`} value={kind} onChange={(e) => setKind(e.target.value as MessageKind)}>
              <option value="INVITE">Invitation</option>
              <option value="REMINDER">Reminder</option>
              <option value="PASS">Entry pass</option>
            </select>
            <Button disabled={!picked.size || !agreed || !!progress} onClick={() => void send()}><Send className="size-4" /> {progress ?? `Send to ${picked.size}`}</Button>
          </div>
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-0.5 size-5 shrink-0" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} /> These guests agreed to get WhatsApp messages about this event. WhatsApp requires this and charges for each message.</label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="size-5" checked={again} onChange={(e) => setAgain(e.target.checked)} /> Also send to guests who already got it</label>
        </Card>
      )}
      {problems.length > 0 && (
        <Card role="alert" className="border-amber-300 bg-amber-50 text-sm text-amber-900">
          <p className="font-semibold">Not sent to {problems.length}</p>
          <ul className="mt-1 max-h-48 overflow-y-auto">{problems.map((p, i) => <li key={i}>{p}</li>)}</ul>
        </Card>
      )}

      {list.guests.length === 0 && <Card className="text-center text-stone-600">No guests here.</Card>}
      {list.guests.map((g) => (
        <Card key={g.id} className="space-y-3">
          <div className="flex items-start gap-3">
            {canBulk && <input type="checkbox" aria-label={`Select ${g.name}`} className="mt-1 size-5 shrink-0" checked={picked.has(g.id)} onChange={() => toggle(g.id)} />}
            <div className="min-w-0 flex-1">
              <Link href={`/f/${functionId}/guests/${g.id}`} className="font-semibold hover:underline">{g.name}</Link>
              {g.isSpecial && <Star aria-label="Special guest" className="ml-1 inline size-4 fill-gold-500 text-gold-500" />}
              <div className="text-sm text-stone-500">{INVITE_LABEL[g.inviteStatus]}{g.rsvpStatus === "YES" && `, ${g.people} people`}{!g.verified && ", not verified"}</div>
              {g.optedOut && <div className="text-sm text-red-700">Asked not to get messages</div>}
            </div>
            <RsvpBadge status={g.rsvpStatus} />
          </div>
          <div className="flex flex-wrap gap-2">
            {g.whatsAppUrl && !g.optedOut ? (
              <a href={g.whatsAppUrl} target="_blank" rel="noreferrer" onClick={() => shared(g)} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-stone-300 bg-white px-4 text-sm font-semibold hover:bg-stone-100">
                <MessageCircle className="size-4" /> {ACTION[g.kind]} on WhatsApp
              </a>
            ) : !g.whatsAppUrl && <Link href={`/f/${functionId}/guests/${g.id}`} className="inline-flex min-h-11 items-center px-1 text-sm font-medium text-brand-700 underline">Add a number</Link>}
            <MarkInvitedButton functionId={functionId} guest={g} onDone={toast} />
            <Button variant="ghost" onClick={() => void navigator.clipboard.writeText(g.link).then(() => toast("Link copied"))}><Copy className="size-4" /> Copy link</Button>
          </div>
        </Card>
      ))}
      {list.pages > 1 && (
        <div className="flex items-center justify-between gap-3">
          <Button variant="secondary" disabled={filters.page <= 1} onClick={() => go({ page: filters.page - 1 })}>Previous</Button>
          <span className="text-sm text-stone-600">Page {filters.page} of {list.pages}</span>
          <Button variant="secondary" disabled={filters.page >= list.pages} onClick={() => go({ page: filters.page + 1 })}>Next</Button>
        </div>
      )}
      {toastNode}
    </div>
  );
}

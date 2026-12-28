"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Ban, Check, Copy, Link2, Share2 } from "lucide-react";
import { api, useAction } from "../api";
import { SaveError, useToast } from "../Feedback";
import { Badge, Button, Card, Field, inputCls } from "../ui";

const ROLE = { SUPER_ADMIN: "Super Admin", OWNER: "Organiser", FUNCTION_MANAGER: "Function Manager", CONTRIBUTOR: "Contributor" } as const;

interface Link {
  id: string;
  url: string;
  role: keyof typeof ROLE;
  requiresApproval: boolean;
  label: string | null;
  expiresAt: string | null;
  maxUses: number | null;
  useCount: number;
  state: "ACTIVE" | "REVOKED" | "EXPIRED" | "USED_UP";
}

export function InviteSettings({ functionId, links }: { functionId: string; links: Link[] }) {
  const router = useRouter();
  const { pending, error, setError, run, retry } = useAction();
  const { toast, toastNode } = useToast();
  const [form, setForm] = useState({ role: "CONTRIBUTOR", requiresApproval: true, label: "", expiresAt: "", maxUses: "" });

  const copy = async (url: string) => {
    await navigator.clipboard.writeText(url);
    toast("Link copied");
  };
  const share = async (l: Link) => {
    if (navigator.share) await navigator.share({ title: "Join on EventsPro", text: "Help plan the guest list", url: l.url }).catch(() => {});
    else await copy(l.url);
  };

  return (
    <div className="space-y-4">
      <SaveError error={error} onRetry={retry} onDismiss={() => setError(null)} />
      <Card>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            void run(async () => {
              const r = await api<{ link: Link }>(`/api/invite-links?functionId=${functionId}`, {
                body: { ...form, label: form.label || null, expiresAt: form.expiresAt || null, maxUses: form.maxUses || null },
              });
              await navigator.clipboard?.writeText(r.link.url).catch(() => {});
              toast("Link created and copied");
              setForm({ ...form, label: "" });
              router.refresh();
            });
          }}
        >
          <h2 className="font-semibold">New invite link</h2>
          <p className="text-sm text-stone-600">Share it yourself on WhatsApp or anywhere. EventsPro sends nothing.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Role">
              <select className={inputCls} value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
                <option value="CONTRIBUTOR">Contributor — adds guests</option>
                <option value="FUNCTION_MANAGER">Function Manager — sees and edits all</option>
              </select>
            </Field>
            <Field label="Label (optional)"><input className={inputCls} placeholder="e.g. Father's side" value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} maxLength={80} /></Field>
            <Field label="Expires on (optional)"><input type="date" className={inputCls} value={form.expiresAt} onChange={(e) => setForm({ ...form, expiresAt: e.target.value })} /></Field>
            <Field label="Max uses (optional)" hint="Blank = reusable"><input type="number" min={1} className={inputCls} value={form.maxUses} onChange={(e) => setForm({ ...form, maxUses: e.target.value })} /></Field>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="size-5" checked={form.requiresApproval} onChange={(e) => setForm({ ...form, requiresApproval: e.target.checked })} />
            I approve each person before they can see anything (recommended)
          </label>
          <Button type="submit" disabled={pending}><Link2 className="size-4" /> Create link</Button>
        </form>
      </Card>

      {links.map((l) => (
        <Card key={l.id} className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold">{l.label || ROLE[l.role]}</span>
            <Badge>{ROLE[l.role]}</Badge>
            {l.state === "ACTIVE" ? <Badge tone="green">Active</Badge> : <Badge tone="red">{l.state.replace("_", " ").toLowerCase()}</Badge>}
            {!l.requiresApproval && <Badge tone="amber">No approval</Badge>}
          </div>
          <div className="break-all rounded-lg bg-stone-100 p-2 font-mono text-xs">{l.url}</div>
          <div className="text-xs text-stone-500">
            Used {l.useCount}{l.maxUses ? ` of ${l.maxUses}` : ""} times{l.expiresAt && ` · expires ${l.expiresAt.slice(0, 10)}`}
          </div>
          <div className="flex flex-wrap gap-2">
            {l.state === "ACTIVE" && (
              <>
                <Button variant="secondary" onClick={() => void copy(l.url)}><Copy className="size-4" /> Copy</Button>
                <Button variant="secondary" onClick={() => void share(l)}><Share2 className="size-4" /> Share</Button>
              </>
            )}
            <Button
              variant="ghost"
              disabled={pending}
              onClick={() => void run(async () => {
                await api(`/api/invite-links/${l.id}?functionId=${functionId}`, { method: "PATCH", body: { revoked: l.state !== "REVOKED" } });
                router.refresh();
              })}
            >
              {l.state === "REVOKED" ? "Restore" : "Revoke"}
            </Button>
          </div>
        </Card>
      ))}
      {toastNode}
    </div>
  );
}

interface Member {
  id: string;
  displayName: string;
  email: string | null;
  phone: string | null;
  role: keyof typeof ROLE;
  status: "PENDING" | "APPROVED" | "BLOCKED";
  canBrowseAllGuests: boolean;
  canSearchExistingByName: boolean;
  canSearchExistingByPhone: boolean;
  canVerifyGuests: boolean;
  canCheckIn: boolean;
  guestsAdded: number;
}

const FLAGS = [
  ["canBrowseAllGuests", "See all guests"],
  ["canSearchExistingByName", "Search by name"],
  ["canSearchExistingByPhone", "Search by phone"],
  ["canVerifyGuests", "Verify guests"],
  ["canCheckIn", "Check guests in"],
] as const;

export function MemberSettings({ functionId, data }: { functionId: string; data: { approvedCount: number; maxApprovedMembers: number; members: Member[] } }) {
  const router = useRouter();
  const { pending, error, setError, run, retry } = useAction();
  const update = (id: string, body: object) =>
    run(async () => {
      await api(`/api/members/${id}?functionId=${functionId}`, { method: "PATCH", body });
      router.refresh();
    });

  return (
    <div className="space-y-3">
      <SaveError error={error} onRetry={retry} onDismiss={() => setError(null)} />
      <p className="text-sm text-stone-600">
        {data.approvedCount} of {data.maxApprovedMembers} approved members. Managers always see, search and verify everything; the switches below are for contributors.
      </p>
      {data.members.map((m) => (
        <Card key={m.id} className="space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <div className="font-semibold">{m.displayName}</div>
              <div className="text-xs text-stone-500">{m.email ?? (m.phone ? `WhatsApp ${m.phone}` : "")} · {m.guestsAdded} guests added</div>
            </div>
            <div className="flex flex-wrap gap-1">
              {m.status === "PENDING" && <Badge tone="amber">Pending</Badge>}
              {m.status === "BLOCKED" && <Badge tone="red">Blocked</Badge>}
              <Badge>{ROLE[m.role]}</Badge>
            </div>
          </div>
          {m.role !== "SUPER_ADMIN" && m.role !== "OWNER" && (
            <>
              <div className="flex flex-wrap gap-2">
                {m.status !== "APPROVED" && (
                  <Button disabled={pending} onClick={() => void update(m.id, { status: "APPROVED" })}><Check className="size-4" /> Approve</Button>
                )}
                {m.status !== "BLOCKED" && (
                  <Button variant="secondary" disabled={pending} onClick={() => confirm(`Block ${m.displayName}?`) && void update(m.id, { status: "BLOCKED" })}><Ban className="size-4" /> Block</Button>
                )}
                <select
                  aria-label="Role"
                  className={`${inputCls} w-auto`}
                  value={m.role}
                  disabled={pending}
                  onChange={(e) => void update(m.id, { role: e.target.value })}
                >
                  <option value="CONTRIBUTOR">Contributor</option>
                  <option value="FUNCTION_MANAGER">Function Manager</option>
                </select>
              </div>
              {m.role === "CONTRIBUTOR" && (
                <div className="grid grid-cols-2 gap-2 text-sm">
                  {FLAGS.map(([key, label]) => (
                    <label key={key} className="flex min-h-10 items-center gap-2">
                      <input type="checkbox" className="size-5" checked={m[key]} disabled={pending} onChange={(e) => void update(m.id, { [key]: e.target.checked })} />
                      {label}
                    </label>
                  ))}
                </div>
              )}
            </>
          )}
        </Card>
      ))}
    </div>
  );
}

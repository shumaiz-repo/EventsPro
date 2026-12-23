"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { PlanDef } from "@/lib/plans";
import type { CustomerRow } from "@/lib/services/customers";
import { api, useAction } from "./api";
import { SaveError, useToast } from "./Feedback";
import { Badge, Button, Card, Field, inputCls } from "./ui";

const STATUS = {
  PENDING: { label: "Waiting for you", tone: "amber" },
  ACTIVE: { label: "Approved", tone: "green" },
  PAUSED: { label: "Paused", tone: "red" },
  DECLINED: { label: "Declined", tone: "stone" },
} as const;

export function CustomerAdmin({ customers, plans, maxEvents, registerUrl }: { customers: CustomerRow[]; plans: PlanDef[]; maxEvents: number; registerUrl: string }) {
  const [q, setQ] = useState("");
  const shown = customers.filter((c) => `${c.name} ${c.email} ${c.phone} ${c.city}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">Customers</h2>
      <p className="text-sm text-stone-600">People who registered to run their own events. Send them this link: <span className="break-all font-medium text-stone-900">{registerUrl}</span></p>
      {customers.length > 5 && <input aria-label="Find a customer" className={inputCls} placeholder="Find a customer" value={q} onChange={(e) => setQ(e.target.value)} />}
      {shown.map((c) => <Customer key={`${c.id}-${c.status}`} c={c} plans={plans} maxEvents={maxEvents} />)}
      {!shown.length && <Card className="text-stone-600">{customers.length ? "Nobody found." : "Nobody has registered yet."}</Card>}
    </section>
  );
}

function Customer({ c, plans, maxEvents }: { c: CustomerRow; plans: PlanDef[]; maxEvents: number }) {
  const router = useRouter();
  const { pending, error, setError, run, retry } = useAction();
  const { toast, toastNode } = useToast();
  const [v, setV] = useState({ planKey: c.planKey, maxEvents: c.maxEvents?.toString() ?? "", decisionNote: c.decisionNote ?? "", adminNote: c.adminNote ?? "" });
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setV({ ...v, [k]: e.target.value });
  const save = (status: CustomerRow["status"], done: string) => run(async () => { await api(`/api/site/customers/${c.id}`, { method: "PATCH", body: { ...v, status } }); toast(done); router.refresh(); });
  const waiting = c.status === "PENDING";
  return (
    <Card className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="font-semibold">{c.name}</div>
          <div className="break-words text-sm text-stone-600">{c.email}, {c.phone}, {c.city}</div>
        </div>
        <Badge tone={STATUS[c.status].tone}>{STATUS[c.status].label}</Badge>
      </div>
      <p className="text-sm text-stone-600">{c.eventType}{c.expectedGuests ? `, about ${c.expectedGuests} guests` : ""}. Registered {c.registered}. Events created: {c.events}.</p>
      {c.message && <p className="whitespace-pre-line break-words rounded-xl bg-stone-100 p-3 text-sm">{c.message}</p>}
      <details open={waiting} className="space-y-3">
        <summary className="min-h-11 cursor-pointer py-2.5 text-sm font-semibold text-brand-700">{waiting ? "Decide" : "Change"}</summary>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Plan" hint={waiting ? undefined : "A new plan also applies to the events they created."}><select className={inputCls} value={v.planKey} onChange={set("planKey")}>{plans.map((p) => <option key={p.key} value={p.key}>{p.name}</option>)}</select></Field>
          <Field label="Events they can create" hint={`Empty means ${maxEvents}, the site's normal limit.`}><input className={inputCls} type="number" min={1} max={1000} value={v.maxEvents} onChange={set("maxEvents")} /></Field>
          <Field label="Note to the customer (optional)"><textarea className={inputCls} rows={2} maxLength={500} value={v.decisionNote} onChange={set("decisionNote")} /></Field>
          <Field label="Private note (only you see it)"><textarea className={inputCls} rows={2} maxLength={1000} value={v.adminNote} onChange={set("adminNote")} /></Field>
        </div>
        <SaveError error={error} onRetry={retry} onDismiss={() => setError(null)} />
        <div className="flex flex-wrap gap-2">
          {c.status === "ACTIVE" ? (
            <>
              <Button disabled={pending} onClick={() => void save("ACTIVE", "Saved")}>Save</Button>
              <Button variant="secondary" disabled={pending} onClick={() => confirm(`Pause ${c.name}? They cannot create new events. Their existing events keep working.`) && void save("PAUSED", "Paused")}>Pause</Button>
            </>
          ) : (
            <>
              <Button disabled={pending} onClick={() => void save("ACTIVE", "Approved. Now tell them on WhatsApp")}>Approve</Button>
              {waiting && <Button variant="secondary" disabled={pending} onClick={() => void save("DECLINED", "Declined")}>Decline</Button>}
            </>
          )}
        </div>
      </details>
      {!waiting && <a href={c.whatsAppUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center text-sm font-semibold text-brand-700 underline">Tell them on WhatsApp</a>}
      {toastNode}
    </Card>
  );
}

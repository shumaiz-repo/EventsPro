"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { FEATURES, FEATURE_KEYS, FREE_PLAN, type PlanDef } from "@/lib/plans";
import type { SiteOverview } from "@/lib/services/plans";
import { api, useAction } from "./api";
import { SaveError, useToast } from "./Feedback";
import { Badge, Button, Card, Field, inputCls } from "./ui";

export function SiteAdmin({ data }: { data: SiteOverview }) {
  const [q, setQ] = useState("");
  const events = data.events.filter((e) => `${e.name} ${e.hostName}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="space-y-8">
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Events</h2>
        {data.events.length > 5 && <input aria-label="Find an event" className={inputCls} placeholder="Find an event" value={q} onChange={(e) => setQ(e.target.value)} />}
        {events.map((e) => <EventPlan key={`${e.id}-${e.planKey}-${e.planUntil}`} e={e} plans={data.plans} />)}
        {!events.length && <Card className="text-stone-600">No events.</Card>}
      </section>
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Plans</h2>
        <p className="text-sm text-stone-600">A change applies at once to every event on that plan. Guests already on a list are never removed.</p>
        <div className="grid gap-4 md:grid-cols-3">{data.plans.map((p) => <PlanEditor key={p.key} plan={p} currency={data.site.currency} />)}</div>
      </section>
      <SiteForm site={data.site} />
    </div>
  );
}

function EventPlan({ e, plans }: { e: SiteOverview["events"][number]; plans: PlanDef[] }) {
  const router = useRouter();
  const { pending, error, setError, run, retry } = useAction();
  const { toast, toastNode } = useToast();
  const [v, setV] = useState({ planKey: e.planRequest ?? e.planKey, planUntil: e.planUntil });
  return (
    <Card className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <Link href={`/f/${e.id}`} className="font-semibold hover:underline">{e.name}</Link>
        <span className="text-sm text-stone-600">{e.hostName}, {e.eventDate}, guests: {e.guests}, team: {e.members}</span>
      </div>
      {e.planRequest && <Badge tone="amber">Asked for {plans.find((p) => p.key === e.planRequest)?.name}</Badge>}
      <SaveError error={error} onRetry={retry} onDismiss={() => setError(null)} />
      <form className="flex flex-wrap items-end gap-3" onSubmit={(ev) => { ev.preventDefault(); void run(async () => { await api(`/api/site/events/${e.id}`, { method: "PATCH", body: v }); toast("Plan saved"); router.refresh(); }); }}>
        <Field label="Plan"><select className={inputCls} value={v.planKey} onChange={(ev) => setV({ ...v, planKey: ev.target.value })}>{plans.map((p) => <option key={p.key} value={p.key}>{p.name}</option>)}</select></Field>
        <Field label="Until (optional)"><input type="date" className={inputCls} value={v.planUntil} onChange={(ev) => setV({ ...v, planUntil: ev.target.value })} /></Field>
        <Button type="submit" variant="secondary" disabled={pending || (!e.planRequest && v.planKey === e.planKey && v.planUntil === e.planUntil)}>Save</Button>
      </form>
      {toastNode}
    </Card>
  );
}

function PlanEditor({ plan, currency }: { plan: PlanDef; currency: string }) {
  const router = useRouter();
  const { pending, error, setError, run, retry } = useAction();
  const { toast, toastNode } = useToast();
  const [v, setV] = useState({ ...plan, price: plan.price === null ? "" : String(plan.price), maxGuests: plan.maxGuests === null ? "" : String(plan.maxGuests), maxApprovedMembers: String(plan.maxApprovedMembers), maxSubFunctions: String(plan.maxSubFunctions) });
  const set = (k: "name" | "price" | "maxGuests" | "maxApprovedMembers" | "maxSubFunctions") => (e: React.ChangeEvent<HTMLInputElement>) => setV({ ...v, [k]: e.target.value });
  return (
    <Card>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); const { key, ...body } = v; void run(async () => { await api(`/api/site/plans/${key}`, { method: "PUT", body }); toast(`${v.name} saved`); router.refresh(); }); }}>
        <Field label="Name"><input className={inputCls} required maxLength={40} value={v.name} onChange={set("name")} /></Field>
        {plan.key !== FREE_PLAN && <Field label={`Price per event (${currency})`} hint="Empty shows “Price not set”."><input className={inputCls} type="number" min={0} step="0.01" value={v.price} onChange={set("price")} /></Field>}
        <Field label="Guests" hint="Empty means unlimited."><input className={inputCls} type="number" min={1} value={v.maxGuests} onChange={set("maxGuests")} /></Field>
        <Field label="Team members"><input className={inputCls} type="number" min={1} required value={v.maxApprovedMembers} onChange={set("maxApprovedMembers")} /></Field>
        <Field label="Sub-functions"><input className={inputCls} type="number" min={1} required value={v.maxSubFunctions} onChange={set("maxSubFunctions")} /></Field>
        <fieldset>
          <legend className="mb-1 text-sm font-medium text-stone-700">Features</legend>
          {FEATURE_KEYS.map((k) => (
            <label key={k} className="flex min-h-9 items-center gap-2 text-sm">
              <input type="checkbox" className="size-5 shrink-0" checked={v.features.includes(k)} onChange={(e) => setV({ ...v, features: e.target.checked ? [...v.features, k] : v.features.filter((f) => f !== k) })} /> {FEATURES[k].label}
            </label>
          ))}
        </fieldset>
        <SaveError error={error} onRetry={retry} onDismiss={() => setError(null)} />
        <Button type="submit" disabled={pending}>Save {plan.name}</Button>
      </form>
      {toastNode}
    </Card>
  );
}

function SiteForm({ site }: { site: SiteOverview["site"] }) {
  const router = useRouter();
  const { pending, error, setError, run, retry } = useAction();
  const { toast, toastNode } = useToast();
  const [v, setV] = useState({ ...site, maxEventsPerUser: String(site.maxEventsPerUser) });
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">Sign-up and currency</h2>
      <Card>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void run(async () => { await api("/api/site", { method: "PUT", body: v }); toast("Saved"); router.refresh(); }); }}>
          <label className="flex items-start gap-3">
            <input type="checkbox" className="mt-0.5 size-5 shrink-0" checked={v.openSignup} onChange={(e) => setV({ ...v, openSignup: e.target.checked })} />
            <span><span className="font-medium">Anyone who signs in can create events</span><span className="block text-sm text-stone-600">They skip your approval, and their events start on the free plan. When this is off, only you and approved customers can create events.</span></span>
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Events per person"><input className={inputCls} type="number" min={1} required value={v.maxEventsPerUser} onChange={(e) => setV({ ...v, maxEventsPerUser: e.target.value })} /></Field>
            <Field label="Currency" hint="A 3-letter code such as USD, AED or INR."><input className={inputCls} maxLength={3} required value={v.currency} onChange={(e) => setV({ ...v, currency: e.target.value.toUpperCase() })} /></Field>
          </div>
          <SaveError error={error} onRetry={retry} onDismiss={() => setError(null)} />
          <Button type="submit" disabled={pending}>Save</Button>
        </form>
        {toastNode}
      </Card>
    </section>
  );
}

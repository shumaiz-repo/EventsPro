"use client";

import { useRouter } from "next/navigation";
import { Check } from "lucide-react";
import { FEATURES, FEATURE_KEYS, priceLabel, type PlanDef } from "@/lib/plans";
import { api, useAction } from "../api";
import { SaveError } from "../Feedback";
import { Badge, Button, Card, cn } from "../ui";

export function PlanSettings({ functionId, plans, currency, current, requested, planUntil, guests, maxGuests, members, maxMembers, isSiteOwner }: {
  functionId: string;
  plans: PlanDef[];
  currency: string;
  current: string;
  requested: string | null;
  planUntil: string | null;
  guests: number;
  maxGuests: number | null;
  members: number;
  maxMembers: number;
  isSiteOwner: boolean;
}) {
  const router = useRouter();
  const { pending, error, setError, run, retry } = useAction();
  const ask = (planKey: string) => run(async () => { await api(`/api/plan-request?functionId=${functionId}`, { body: { planKey } }); router.refresh(); });
  return (
    <div className="space-y-4">
      <SaveError error={error} onRetry={retry} onDismiss={() => setError(null)} />
      <Card>
        <h2 className="font-semibold">{plans.find((p) => p.key === current)?.name} plan</h2>
        <p className="mt-1 text-stone-700">{guests}{maxGuests !== null && ` of ${maxGuests}`} guests, {members} of {maxMembers} team members</p>
        <p className="mt-1 text-sm text-stone-600">One guest is one entry on the list: a person or a household.{planUntil && ` This plan runs until ${planUntil}.`}</p>
        {isSiteOwner && <p className="mt-2 text-sm text-stone-600">You own this site, so you can change this event&apos;s plan on the Site page.</p>}
      </Card>
      <div className="grid gap-4 md:grid-cols-3">
        {plans.map((p) => (
          <Card key={p.key} className={cn("flex flex-col gap-3", p.key === current && "border-brand-700")}>
            <div>
              <h3 className="flex items-center gap-2 text-lg font-bold">{p.name} {p.key === current && <Badge tone="green">This event</Badge>}</h3>
              <p className="text-stone-600">{priceLabel(p.price, currency)}</p>
            </div>
            <ul className="space-y-1 text-sm">
              <li className="font-medium">{p.maxGuests === null ? "Unlimited guests" : `Up to ${p.maxGuests} guests`}</li>
              <li>{p.maxApprovedMembers} team members</li>
              {FEATURE_KEYS.filter((k) => p.features.includes(k)).map((k) => <li key={k} className="flex gap-1.5"><Check className="mt-0.5 size-4 shrink-0 text-brand-700" /> {FEATURES[k].label}</li>)}
            </ul>
            {!isSiteOwner && p.key !== current && (
              <Button className="mt-auto" variant="secondary" disabled={pending || requested === p.key} onClick={() => void ask(p.key)}>{requested === p.key ? "Requested" : `Ask for ${p.name}`}</Button>
            )}
          </Card>
        ))}
      </div>
    </div>
  );
}

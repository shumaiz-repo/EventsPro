"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, useAction } from "./api";
import { SaveError } from "./Feedback";
import { Button, Card, Field, inputCls } from "./ui";

export interface RegisterValues { name: string; phone: string; city: string; eventType: string; expectedGuests: string; message: string; requestedPlan: string }

export function RegisterForm({ initial, types, plans, again }: { initial: RegisterValues; types: { key: string; label: string }[]; plans: { key: string; name: string }[]; again: boolean }) {
  const router = useRouter();
  const { pending, error, setError, run, retry } = useAction();
  const [v, setV] = useState(initial);
  const [acceptTerms, setAccept] = useState(false);
  const set = (k: keyof RegisterValues) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setV({ ...v, [k]: e.target.value });
  return (
    <Card className="p-5">
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void run(async () => { await api("/api/register", { body: { ...v, acceptTerms } }); router.replace("/register"); router.refresh(); window.scrollTo(0, 0); }); }}>
        <Field label="Your name" required><input className={inputCls} required maxLength={120} autoComplete="name" value={v.name} onChange={set("name")} /></Field>
        <Field label="WhatsApp number" required hint="With the country code, such as +91 or +971. We use it to tell you when you are approved.">
          <input className={inputCls} type="tel" required maxLength={30} autoComplete="tel" placeholder="+91 98470 12345" value={v.phone} onChange={set("phone")} />
        </Field>
        <Field label="City" required><input className={inputCls} required maxLength={120} autoComplete="address-level2" value={v.city} onChange={set("city")} /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="What are you planning?" required>
            <select className={inputCls} value={v.eventType} onChange={set("eventType")}>{types.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}</select>
          </Field>
          <Field label="Guests, roughly (optional)"><input className={inputCls} type="number" inputMode="numeric" min={1} max={100000} value={v.expectedGuests} onChange={set("expectedGuests")} /></Field>
        </div>
        <Field label="Plan" required hint="Every plan is free during the launch. If that changes, we will ask you first.">
          <select className={inputCls} value={v.requestedPlan} onChange={set("requestedPlan")}>{plans.map((p) => <option key={p.key} value={p.key}>{p.name}</option>)}</select>
        </Field>
        <Field label="Anything we should know? (optional)"><textarea className={inputCls} rows={3} maxLength={500} value={v.message} onChange={set("message")} /></Field>
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" required className="mt-0.5 size-5 shrink-0" checked={acceptTerms} onChange={(e) => setAccept(e.target.checked)} />
          <span>
            I agree to the <Link href="/terms" target="_blank" className="font-medium text-brand-700 underline">Terms of Service</Link> and have read the <Link href="/privacy" target="_blank" className="font-medium text-brand-700 underline">Privacy Policy</Link>.
          </span>
        </label>
        <SaveError error={error} onRetry={retry} onDismiss={() => setError(null)} />
        <Button type="submit" className="w-full" disabled={pending}>{pending ? "Sending…" : again ? "Send again" : "Send registration"}</Button>
      </form>
    </Card>
  );
}

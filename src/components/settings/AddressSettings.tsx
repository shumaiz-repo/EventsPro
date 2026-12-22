"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { slugProblem } from "@/lib/address";
import { api, useAction } from "../api";
import { SaveError, useToast } from "../Feedback";
import { Button, Card, inputCls } from "../ui";

const suggest = (name: string) => name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "").slice(0, 40);

export function AddressSettings({ functionId, slug, eventName, root }: { functionId: string; slug: string | null; eventName: string; root: string }) {
  const router = useRouter();
  const { pending, error, setError, run, retry } = useAction();
  const { toast, toastNode } = useToast();
  const [v, setV] = useState(slug ?? suggest(eventName));
  const problem = v ? slugProblem(v) : null;
  return (
    <Card>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void run(async () => { await api(`/api/functions/${functionId}`, { method: "PATCH", body: { slug: v } }); toast("Saved"); router.refresh(); }); }}>
        <h2 className="font-semibold">Web address</h2>
        <p className="text-sm text-stone-600">Guest links start with this name. The front page shows only the event&apos;s name and host.</p>
        <label className="block">
          <span className="sr-only">Name in the address</span>
          <span className="flex items-center gap-2">
            <input className={`${inputCls} min-w-0 flex-1`} autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={40} value={v} onChange={(e) => setV(e.target.value.toLowerCase().replace(/\s+/g, ""))} />
            <span className="shrink-0 text-stone-600">.{root}</span>
          </span>
        </label>
        {problem && <p className="text-sm text-red-700">{problem}.</p>}
        {slug && v !== slug && <p className="text-sm text-stone-600">Links you already sent keep working.</p>}
        <SaveError error={error} onRetry={retry} onDismiss={() => setError(null)} />
        <Button type="submit" variant="secondary" disabled={pending || !!problem || v === (slug ?? "")}>{slug && !v ? "Remove address" : "Save address"}</Button>
      </form>
      {toastNode}
    </Card>
  );
}

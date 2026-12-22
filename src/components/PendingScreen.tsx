"use client";

import Link from "next/link";
import { useState } from "react";
import { Hourglass } from "lucide-react";
import { api, useAction } from "./api";
import { SaveError } from "./Feedback";
import { Button, Card, Field, inputCls } from "./ui";

/** A pending member sees no function data — only this screen and their own display name. */
export function PendingScreen({ functionId, functionName, displayName }: { functionId: string; functionName: string; displayName: string }) {
  const [name, setName] = useState(displayName);
  const [saved, setSaved] = useState(false);
  const { pending, error, setError, run, retry } = useAction();

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-5 py-10">
      <Card className="space-y-4 p-6">
        <Hourglass className="size-8 text-amber-600" />
        <div>
          <h1 className="text-xl font-bold">Waiting for approval from the organiser</h1>
          <p className="mt-1 text-stone-600">You have joined {functionName}. You can start adding guests once the organiser approves you.</p>
        </div>
        <SaveError error={error} onRetry={retry} onDismiss={() => setError(null)} />
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void run(async () => {
              await api(`/api/me/membership?functionId=${functionId}`, { method: "PATCH", body: { displayName: name } });
              setSaved(true);
            });
          }}
          className="space-y-3"
        >
          <Field label="Your name as others will see it" hint={saved ? "Saved." : "e.g. Shameer (Father's side)"}>
            <input className={inputCls} value={name} onChange={(e) => { setName(e.target.value); setSaved(false); }} maxLength={80} />
          </Field>
          <Button type="submit" variant="secondary" disabled={pending || !name.trim()}>
            Save name
          </Button>
        </form>
        <Link href="/" className="block text-sm font-semibold text-brand-700">
          Back to your functions
        </Link>
      </Card>
    </main>
  );
}

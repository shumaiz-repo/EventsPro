"use client";

import { useState } from "react";
import { Download, Trash2 } from "lucide-react";
import { sameName } from "@/lib/same-name";
import { api, useAction } from "../api";
import { SaveError } from "../Feedback";
import { Button, Card, Field, inputCls } from "../ui";

export function DeleteEvent({ functionId, name, guests, members }: { functionId: string; name: string; guests: number; members: number }) {
  const { pending, error, setError, run, retry } = useAction();
  const [open, setOpen] = useState(false);
  const [deleted, setDeleted] = useState(false);
  const [typed, setTyped] = useState("");
  const busy = pending || deleted;
  const close = () => { setOpen(false); setTyped(""); setError(null); };
  const remove = () => run(async () => {
    await api(`/api/functions/${functionId}`, { method: "DELETE", body: { confirmName: typed } });
    setDeleted(true);
    window.location.replace("/?deleted=1"); // a full load, so no page of the event stays in memory
  });
  return (
    <Card className="space-y-3 border-red-200">
      <h2 className="font-semibold">Delete this event</h2>
      <p className="text-sm text-stone-600">
        Removes the event and everything in it for good. If the event is only called off, mark it as Cancelled under Replies and guests instead, so guests can see that.
      </p>
      {!open ? (
        <Button variant="secondary" className="text-red-700" onClick={() => setOpen(true)}><Trash2 className="size-4" /> Delete event</Button>
      ) : (
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void remove(); }}>
          <div className="space-y-2 rounded-xl bg-red-50 p-3 text-sm text-red-900">
            <p className="font-semibold">This cannot be undone.</p>
            <ul className="list-disc space-y-1 pl-5">
              <li>All guests ({guests} on the list now), replies, messages, tasks and check-ins are deleted.</li>
              <li>{members === 1 ? "The 1 team member loses" : `All ${members} team members lose`} access.</li>
              <li>Invitation links and entry passes stop working.</li>
              <li>Excel files and Google Drive backups you already saved are not deleted.</li>
            </ul>
          </div>
          <a href={`/api/backup?functionId=${functionId}`} className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-brand-700 underline">
            <Download className="size-4" /> Download an Excel copy first
          </a>
          <Field label={`To confirm, type the event's name: ${name}`}>
            <input className={inputCls} value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" autoCorrect="off" spellCheck={false} disabled={busy} />
          </Field>
          <SaveError error={error} onRetry={retry} onDismiss={() => setError(null)} />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" variant="danger" disabled={busy || !sameName(typed, name)}>{busy ? "Deleting…" : "Delete for good"}</Button>
            <Button type="button" variant="secondary" onClick={close} disabled={busy}>Keep the event</Button>
          </div>
        </form>
      )}
    </Card>
  );
}

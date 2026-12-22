"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { InboxRow } from "@/lib/services/invitations";
import { api, useAction } from "./api";
import { SaveError, useToast } from "./Feedback";
import { RsvpBadge } from "./InviteList";
import { Badge, Button, Card, inputCls } from "./ui";

export function MessageInbox({ functionId, messages, connected }: { functionId: string; messages: InboxRow[]; connected: boolean }) {
  const router = useRouter();
  const { pending, error, setError, run, retry } = useAction();
  const { toast, toastNode } = useToast();
  const [open, setOpen] = useState<string | null>(null);
  const [text, setText] = useState("");
  const unread = messages.filter((m) => m.unread).length;

  if (!messages.length) {
    return (
      <Card className="py-10 text-center">
        <h1 className="font-semibold">No messages yet</h1>
        <p className="mx-auto mt-1 max-w-sm text-sm text-stone-600">Greetings that guests write on their invitation show up here{connected ? ", and so do their WhatsApp replies" : ""}.</p>
      </Card>
    );
  }
  return (
    <div className="space-y-3">
      <SaveError error={error} onRetry={retry} onDismiss={() => setError(null)} />
      {unread > 0 && (
        <Button variant="secondary" disabled={pending} onClick={() => void run(async () => { await api(`/api/messages/read?functionId=${functionId}`, { method: "POST" }); router.refresh(); })}>Mark {unread} as read</Button>
      )}
      {messages.map((m) => (
        <Card key={m.id} className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <Link href={`/f/${functionId}/guests/${m.guest.id}`} className="font-semibold hover:underline">{m.guest.name}</Link>
            {m.unread && <Badge tone="blue">New</Badge>}
            <RsvpBadge status={m.guest.rsvpStatus} />
            <span className="ml-auto text-xs text-stone-500" suppressHydrationWarning>{new Date(m.at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}, {m.channel === "WHATSAPP" ? "WhatsApp" : "invitation page"}</span>
          </div>
          <p className="whitespace-pre-line break-words">{m.body}</p>
          {connected && m.canReply ? (
            open === m.id ? (
              <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); void run(async () => { await api(`/api/messages/reply?functionId=${functionId}`, { body: { guestId: m.guest.id, text } }); setText(""); setOpen(null); toast("Reply sent"); router.refresh(); }); }}>
                <textarea aria-label="Your reply" className={inputCls} rows={2} maxLength={1000} required value={text} onChange={(e) => setText(e.target.value)} />
                <div className="flex gap-2"><Button type="submit" disabled={pending}>Send on WhatsApp</Button><Button type="button" variant="ghost" onClick={() => setOpen(null)}>Cancel</Button></div>
              </form>
            ) : <Button variant="secondary" onClick={() => { setOpen(m.id); setText(""); }}>Reply</Button>
          ) : m.guest.digits && (
            <a className="inline-flex min-h-11 items-center text-sm font-semibold text-brand-700" target="_blank" rel="noreferrer" href={`https://wa.me/${m.guest.digits}`}>Reply from my WhatsApp</a>
          )}
        </Card>
      ))}
      {toastNode}
    </div>
  );
}

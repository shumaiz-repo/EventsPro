"use client";

import { useEffect, useRef, useState } from "react";
import { ImagePlus, Send, X } from "lucide-react";
import { AI_PROVIDERS, type AiProviderKey } from "@/lib/ai-options";
import type { AssistantReply } from "@/lib/services/assistant";
import { api, ApiFailure } from "./api";
import { useToast } from "./Feedback";
import { ReviewList, newRow, type EventLists, type ReviewRow } from "./ReviewList";
import { Button, Card, cn, inputCls } from "./ui";

interface Message {
  role: "user" | "assistant";
  text: string;
  pictures?: number;
}
interface Picture {
  mediaType: "image/jpeg";
  data: string;
}

/** Phone screenshots are large. A smaller copy is just as readable and quicker to send. */
async function shrink(file: File): Promise<Picture> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return { mediaType: "image/jpeg", data: canvas.toDataURL("image/jpeg", 0.8).split(",")[1] };
}

function applyChanges(lists: EventLists, rows: ReviewRow[], sentKeys: string[], changes: AssistantReply["changes"]): ReviewRow[] {
  let next = rows;
  for (const { action, row, ...fields } of changes) {
    if (action === "add") {
      if (next.length < 500) next = [...next, newRow(lists, fields)];
      continue;
    }
    // Row numbers refer to the list as it was sent, not as it is by now.
    const key = sentKeys[row - 1];
    next = action === "remove" ? next.filter((r) => r.key !== key) : next.map((r) => (r.key === key ? { ...r, ...fields, noPhone: fields.noPhone || (r.noPhone && !fields.phone) } : r));
  }
  return next;
}

export function AssistantChat({ lists, provider }: { lists: EventLists; provider: AiProviderKey }) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [rows, setRows] = useState<ReviewRow[]>([]);
  const [text, setText] = useState("");
  const [pictures, setPictures] = useState<Picture[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { toast, toastNode } = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (messages.length) endRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [messages.length, busy]);

  const send = async () => {
    const message = text.trim();
    if (busy || (!message && !pictures.length)) return;
    setBusy(true);
    setError(null);
    const sent = rows;
    const subName = new Map(lists.subFunctions.map((s) => [s.id, s.name]));
    try {
      const res = await api<AssistantReply>(`/api/assistant?functionId=${lists.functionId}`, {
        body: {
          message,
          images: pictures,
          history: messages.slice(-12).map((m) => ({ role: m.role, text: m.text })),
          draft: sent.map((r) => ({
            name: r.name, phone: r.phone, category: r.category, location: r.location, headcount: r.headcount,
            gents: r.gents, ladies: r.ladies, kids: r.kids, notes: r.notes,
            invitedTo: r.subIds.flatMap((id) => subName.get(id) ?? []),
          })),
        },
      });
      setRows((now) => applyChanges(lists, now, sent.map((r) => r.key), res.changes));
      setMessages((m) => [
        ...m,
        { role: "user", text: message || "Add the people in the picture.", pictures: pictures.length },
        { role: "assistant", text: res.reply || "Done." },
      ]);
      setText("");
      setPictures([]);
    } catch (e) {
      // The typed message stays in the box, so it can be sent again.
      setError(e instanceof ApiFailure ? e.message : "The assistant did not answer. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const addPictures = async (files: FileList | null) => {
    setError(null);
    try {
      const small = await Promise.all([...(files ?? [])].slice(0, 3 - pictures.length).map(shrink));
      setPictures((p) => [...p, ...small].slice(0, 3));
    } catch {
      setError("That picture could not be opened. Try a screenshot.");
    }
  };

  return (
    <div className="space-y-4">
      <Card className="space-y-3">
        <div className="space-y-2" aria-live="polite">
          <Bubble role="assistant">Tell me who to add, paste a list, or send a screenshot. For example: Add Rasheed and family, 5 people, and Najeeb from Dubai for the Nikah.</Bubble>
          {messages.map((m, i) => (
            <Bubble key={i} role={m.role}>
              {m.text}
              {!!m.pictures && <span className="mt-1 block text-xs opacity-80">{m.pictures} picture{m.pictures > 1 ? "s" : ""}</span>}
            </Bubble>
          ))}
          {busy && <Bubble role="assistant">Reading…</Bubble>}
          <div ref={endRef} />
        </div>
        {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}
        {pictures.length > 0 && (
          <div className="flex gap-2">
            {pictures.map((p, i) => (
              <div key={i} className="relative">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`data:${p.mediaType};base64,${p.data}`} alt={`Picture ${i + 1}`} className="size-16 rounded-lg border border-stone-200 object-cover" />
                <button type="button" aria-label={`Remove picture ${i + 1}`} className="absolute -right-2 -top-2 grid size-7 place-items-center rounded-full bg-stone-900 text-white" onClick={() => setPictures((x) => x.filter((_, n) => n !== i))}><X className="size-4" /></button>
              </div>
            ))}
          </div>
        )}
        <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); void send(); }}>
          <input ref={fileRef} type="file" accept="image/*" multiple className="hidden" onChange={(e) => { void addPictures(e.target.files).then(() => { if (fileRef.current) fileRef.current.value = ""; }); }} />
          <Button type="button" variant="secondary" aria-label="Add a picture" disabled={busy || pictures.length >= 3} onClick={() => fileRef.current?.click()}><ImagePlus className="size-5" /></Button>
          <textarea aria-label="Message" className={cn(inputCls, "max-h-48 min-h-11")} rows={2} maxLength={20000} placeholder="Type or paste names" value={text} disabled={busy} onChange={(e) => setText(e.target.value)} />
          <Button type="submit" aria-label="Send" disabled={busy || (!text.trim() && !pictures.length)}><Send className="size-5" /></Button>
        </form>
        <p className="text-xs text-stone-500">What you send here, and the list below, goes to {AI_PROVIDERS[provider].label} ({AI_PROVIDERS[provider].company}) to be read. Saved guests are not sent.</p>
      </Card>

      {rows.length > 0 && (
        <div className="space-y-3">
          <h2 className="text-lg font-semibold">Check before adding</h2>
          <ReviewList lists={lists} rows={rows} setRows={setRows} source="ASSISTANT" onSaved={(n) => toast(`${n} added to the guest list`)} />
        </div>
      )}
      {toastNode}
    </div>
  );
}

function Bubble({ role, children }: { role: "user" | "assistant"; children: React.ReactNode }) {
  return (
    <div className={cn("w-fit max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-4 py-2.5 text-sm", role === "user" ? "ml-auto bg-brand-700 text-white" : "bg-stone-100 text-stone-900")}>{children}</div>
  );
}

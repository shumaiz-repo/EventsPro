"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { ExternalLink, FileText, Link2, Upload } from "lucide-react";
import type { CardDto } from "@/lib/services/cards";
import { api, useAction } from "./api";
import { SaveError, useToast } from "./Feedback";
import { Button, Card, Field, LinkButton, inputCls } from "./ui";

export function CardPicture({ card }: { card: CardDto }) {
  if (card.kind === "IMAGE") return <img src={card.file!} alt="" className="size-16 shrink-0 rounded-lg border border-stone-200 object-cover" />;
  const Icon = card.kind === "PDF" ? FileText : Link2;
  return <span className="grid size-16 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-800"><Icon className="size-6" /></span>;
}

export const cardKindLabel = (c: CardDto) => (c.kind === "LINK" ? "Digital card link" : `${c.kind === "PDF" ? "PDF" : "Picture"}, ${c.size! < 1024 * 1024 ? `${Math.max(1, Math.round(c.size! / 1024))} KB` : `${(c.size! / 1024 / 1024).toFixed(1)} MB`}`);

export function CardManager({ functionId, cards, canManage, max }: { functionId: string; cards: CardDto[]; canManage: boolean; max: number }) {
  const router = useRouter();
  const { pending, error, setError, run, retry } = useAction();
  const { toast, toastNode } = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [link, setLink] = useState({ name: "", url: "" });
  const at = `functionId=${functionId}`;

  const upload = (file: File) =>
    run(async () => {
      const form = new FormData();
      form.set("file", file);
      await api(`/api/cards?${at}`, { form });
      toast("Card added");
      router.refresh();
    });
  const addLink = () =>
    run(async () => {
      await api(`/api/cards?${at}`, { body: link });
      setLink({ name: "", url: "" });
      toast("Card added");
      router.refresh();
    });
  const remove = (c: CardDto) => {
    if (!confirm(c.kind === "LINK" ? `Remove "${c.name}"?` : `Remove "${c.name}"? The link in invitations already sent will stop working.`)) return;
    void run(async () => {
      await api(`/api/cards/${c.id}?${at}`, { method: "DELETE" });
      toast("Card removed");
      router.refresh();
    });
  };

  return (
    <div className="space-y-4">
      <SaveError error={error} onRetry={retry} onDismiss={() => setError(null)} />
      {cards.length === 0 && <Card className="py-8 text-center text-stone-600">No cards yet.{canManage ? " Upload your wedding card or add its link below." : " The organiser can add them."}</Card>}
      {cards.map((c) => (
        <Card key={c.id} className="space-y-3">
          <div className="flex items-center gap-3">
            <CardPicture card={c} />
            <div className="min-w-0"><div className="break-words font-semibold">{c.name}</div><div className="text-sm text-stone-600">{cardKindLabel(c)}</div></div>
          </div>
          <div className="flex flex-wrap gap-2">
            <LinkButton href={`/f/${functionId}/invitations/send?card=${c.id}`}>Send this card</LinkButton>
            <a href={c.link} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-2 px-2 text-sm font-semibold text-brand-700"><ExternalLink className="size-4" /> Open</a>
            {canManage && <Button variant="ghost" disabled={pending} onClick={() => remove(c)}>Remove</Button>}
          </div>
        </Card>
      ))}
      {canManage && cards.length < max && (
        <>
          <Card className="space-y-3">
            <h2 className="font-semibold">Upload a card</h2>
            <p className="text-sm text-stone-600">PDF, JPG, PNG or WebP, up to 4 MB. Anyone who has the card&apos;s link can open it.</p>
            <input ref={fileRef} type="file" className="sr-only" aria-label="Card file" accept="application/pdf,image/png,image/jpeg,image/webp" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void upload(f); }} />
            <Button disabled={pending} onClick={() => fileRef.current?.click()}><Upload className="size-4" /> {pending ? "Saving…" : "Choose a file"}</Button>
          </Card>
          <Card>
            <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void addLink(); }}>
              <h2 className="font-semibold">Add a digital card link</h2>
              <Field label="Name"><input className={inputCls} maxLength={80} placeholder="Animated card" value={link.name} onChange={(e) => setLink({ ...link, name: e.target.value })} /></Field>
              <Field label="Link" hint="For example a card website, a video or an online album. Guests must be able to open it without signing in."><input className={inputCls} inputMode="url" autoCapitalize="none" placeholder="https://" value={link.url} onChange={(e) => setLink({ ...link, url: e.target.value })} /></Field>
              <Button type="submit" variant="secondary" disabled={pending || !link.name.trim() || !link.url.trim()}>Add link</Button>
            </form>
          </Card>
        </>
      )}
      {toastNode}
    </div>
  );
}

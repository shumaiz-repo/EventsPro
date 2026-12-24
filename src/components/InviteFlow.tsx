"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Copy, HandHeart, MessageCircle, MessageSquare, Phone, Share2 } from "lucide-react";
import type { InviteVia } from "@/lib/invite-status";
import type { CardDto } from "@/lib/services/cards";
import type { InviteQueue } from "@/lib/services/invite-flow";
import type { MessageKind } from "@/lib/validation";
import { api, useAction } from "./api";
import { cardKindLabel, CardPicture } from "./CardManager";
import { SaveError, useToast } from "./Feedback";
import { Button, Card, Field, LinkButton, cn, inputCls } from "./ui";

const CHANNELS: { via: InviteVia; label: string; hint: string; icon: typeof Phone }[] = [
  { via: "WHATSAPP", label: "My WhatsApp", hint: "The message is ready. You press Send.", icon: MessageCircle },
  { via: "SMS", label: "SMS from my phone", hint: "Your mobile plan may charge for each one.", icon: MessageSquare },
  { via: "CALL", label: "Phone call", hint: "Call each guest and tick them off.", icon: Phone },
  { via: "IN_PERSON", label: "In person or printed card", hint: "Tick guests off as you visit them.", icon: HandHeart },
];
const KIND_LABEL: Record<MessageKind, string> = { INVITE: "Invitation", REMINDER: "Reminder to guests who have not replied", PASS: "Entry pass" };
const primaryLink = "flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-brand-700 px-4 text-sm font-semibold text-white hover:bg-brand-800";

type Pick = { id: string; name: string };

export function InviteFlow({ functionId, guest, kinds, initial, categories, parts, cards, canAddCards, guestLink }: {
  functionId: string;
  /** Set when inviting one guest instead of a group. */
  guest: Pick | null;
  kinds: MessageKind[];
  initial: { categoryId: string; cardId: string };
  categories: Pick[];
  parts: Pick[];
  cards: CardDto[];
  canAddCards: boolean;
  guestLink: boolean;
}) {
  const router = useRouter();
  const { pending, error, setError, run, retry } = useAction();
  const { toast, toastNode } = useToast();
  const [kind, setKind] = useState<MessageKind>(kinds[0]);
  const [categoryId, setCategoryId] = useState(initial.categoryId);
  const [subFunctionId, setSubFunctionId] = useState("");
  const [via, setVia] = useState<InviteVia>("WHATSAPP");
  const [cardId, setCardId] = useState(initial.cardId || (cards.length === 1 ? cards[0].id : ""));
  const [attach, setAttach] = useState(false);
  const [canShare, setCanShare] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [queue, setQueue] = useState<InviteQueue | null>(null);
  const [index, setIndex] = useState(0);
  const [opened, setOpened] = useState(false);
  const [done, setDone] = useState(0);

  const written = via === "WHATSAPP" || via === "SMS";
  const card = kind === "INVITE" && via !== "CALL" ? cards.find((c) => c.id === cardId) : undefined;
  const asFile = written && !!card?.file && attach && canShare;

  useEffect(() => {
    // Only phones and some computers can hand a file to another app.
    try {
      setCanShare(!!navigator.canShare?.({ files: [new File(["x"], "card.pdf", { type: "application/pdf" })] }));
    } catch {
      setCanShare(false);
    }
  }, []);

  const start = () =>
    run(async () => {
      const q = await api<InviteQueue>(`/api/invitations/queue?functionId=${functionId}`, {
        body: { guestId: guest?.id, categoryId, subFunctionId, via, kind, cardId: written ? card?.id : undefined, attach: asFile },
      });
      if (asFile) {
        // Loaded first, because sharing must start directly from a tap.
        const res = await fetch(card!.file!);
        if (!res.ok) throw new Error("The card could not be loaded. Try again.");
        setFile(new File([await res.blob()], card!.fileName!, { type: card!.mime! }));
      }
      setQueue(q);
      setIndex(0);
      setDone(0);
      setOpened(false);
      window.scrollTo(0, 0);
    });

  const next = () => {
    setOpened(false);
    setIndex((i) => i + 1);
    window.scrollTo(0, 0);
  };

  if (queue && queue.guests[index]) {
    const g = queue.guests[index];
    const record = () =>
      run(async () => {
        await api(`/api/invitations/shared?functionId=${functionId}`, { body: { guestId: g.id, kind, via, cardId: card?.id, attach: asFile } });
        setDone((n) => n + 1);
        next();
      });
    const share = async () => {
      try {
        await navigator.share({ files: [file!], text: g.text });
        setOpened(true);
      } catch (e) {
        if ((e as Error).name !== "AbortError") toast("Sharing did not work here. Go back and send the card as a link.");
      }
    };
    const href = via === "WHATSAPP" ? `https://wa.me/${g.number.slice(1)}?text=${encodeURIComponent(g.text)}` : via === "SMS" ? `sms:${g.number}?&body=${encodeURIComponent(g.text)}` : `tel:${g.number}`;
    const ask = opened || via === "IN_PERSON";
    return (
      <Card className="space-y-4">
        {queue.guests.length > 1 && (
          <div>
            <div className="flex justify-between text-sm text-stone-600"><span>Guest {index + 1} of {queue.guests.length}</span><span>{done} done</span></div>
            <div aria-hidden className="mt-1 h-2 overflow-hidden rounded-full bg-stone-100"><div className="h-full rounded-full bg-brand-600" style={{ width: `${(index / queue.guests.length) * 100}%` }} /></div>
          </div>
        )}
        <div aria-live="polite">
          <h1 className="break-words text-xl font-bold">{g.name}</h1>
          <p className="text-sm text-stone-600">{[g.category, `${g.people} ${g.people === 1 ? "person" : "people"}`, g.number].filter(Boolean).join(", ")}</p>
        </div>
        {written && <p className="max-h-60 overflow-y-auto whitespace-pre-line break-words rounded-xl bg-stone-100 p-3 text-sm">{g.text}</p>}
        {card && !written && <p className="text-sm text-stone-600">Card: {card.name}</p>}
        {asFile ? (
          <>
            <Button className="min-h-12 w-full" onClick={() => void share()}><Share2 className="size-4" /> Share the card file</Button>
            <p className="text-sm text-stone-600">Choose the app, then pick <strong>{g.name}</strong> yourself. If the message is missing, copy it and paste it there.</p>
            <Button variant="ghost" onClick={() => void navigator.clipboard.writeText(g.text).then(() => toast("Message copied"))}><Copy className="size-4" /> Copy the message</Button>
          </>
        ) : via !== "IN_PERSON" && (
          <a key={g.id} href={href} target={via === "WHATSAPP" ? "_blank" : undefined} rel="noreferrer" onClick={() => setOpened(true)} className={opened ? "flex min-h-11 w-full items-center justify-center text-sm font-semibold text-brand-700 underline" : primaryLink}>
            {opened ? (via === "CALL" ? "Call again" : "Open it again") : via === "WHATSAPP" ? "Open in WhatsApp" : via === "SMS" ? "Open SMS" : `Call ${g.name}`}
          </a>
        )}
        {ask && (
          <div className="space-y-2 border-t border-stone-100 pt-3">
            <p className="font-medium">{written ? "Did you send it?" : via === "CALL" ? "Did you reach and invite them?" : "Did you invite them?"}</p>
            <Button className="min-h-12 w-full" disabled={pending} onClick={() => void record()}>{pending ? "Saving…" : `Yes, ${index + 1 < queue.guests.length ? "next guest" : "finish"}`}</Button>
          </div>
        )}
        <Button variant="secondary" className="w-full" disabled={pending} onClick={next}>{ask ? "No, leave as not done" : "Skip this guest"}</Button>
        <SaveError error={error} onRetry={retry} onDismiss={() => setError(null)} />
        <p className="text-center text-sm text-stone-600">You can stop at any time. Guests you confirmed stay saved. <button type="button" className="min-h-10 font-medium text-brand-700 underline" onClick={() => { setQueue(null); router.refresh(); }}>Stop here</button></p>
        {toastNode}
      </Card>
    );
  }

  if (queue) {
    const missed = [queue.noNumber && `${queue.noNumber} without a number for this channel`, queue.optedOut && `${queue.optedOut} asked not to get messages`].filter(Boolean);
    return (
      <Card className="space-y-4 py-8 text-center">
        <h1 className="text-lg font-semibold">{queue.guests.length === 0 ? "Nobody to go through here" : `${done} of ${queue.guests.length} done`}</h1>
        {queue.guests.length > done && <p className="text-sm text-stone-600">Skipped and not changed: {queue.guests.length - done}.</p>}
        {missed.length > 0 && <p className="text-sm text-amber-800">Left out: {missed.join(", ")}.</p>}
        <div className="flex flex-wrap justify-center gap-2">
          <LinkButton href={guest ? `/f/${functionId}/guests/${guest.id}` : `/f/${functionId}/invitations`}>{guest ? "Back to the guest" : "See invite status"}</LinkButton>
          <Button variant="secondary" onClick={() => { setQueue(null); router.refresh(); }}>{guest ? "Try another way" : "Invite another group"}</Button>
        </div>
      </Card>
    );
  }

  const option = (selected: boolean) => cn("flex min-h-14 w-full items-center gap-3 rounded-xl border p-3 text-left", selected ? "border-brand-700 bg-brand-50 ring-1 ring-brand-700" : "border-stone-300 bg-white");
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void start(); }}>
      <Card className="space-y-3">
        <h1 className="text-lg font-semibold">{guest ? `Invite ${guest.name}` : "Who"}</h1>
        {kinds.length > 1 ? (
          <Field label="What to send"><select className={inputCls} value={kind} onChange={(e) => setKind(e.target.value as MessageKind)}>{kinds.map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}</select></Field>
        ) : kinds[0] !== "INVITE" && <p className="text-sm text-stone-600">{KIND_LABEL[kinds[0]]}</p>}
        {!guest && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Category"><select className={inputCls} value={categoryId} onChange={(e) => setCategoryId(e.target.value)}><option value="">Everyone</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}<option value="none">No category</option></select></Field>
            <Field label="Invited to"><select className={inputCls} value={subFunctionId} onChange={(e) => setSubFunctionId(e.target.value)}><option value="">Any part</option>{parts.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
          </div>
        )}
        {!guest && kind === "INVITE" && <p className="text-sm text-stone-600">Guests who are already invited are left out.</p>}
      </Card>

      <Card className="space-y-2">
        <h2 className="font-semibold">How</h2>
        {CHANNELS.map((c) => (
          <button key={c.via} type="button" aria-pressed={via === c.via} onClick={() => setVia(c.via)} className={option(via === c.via)}>
            <c.icon className="size-5 shrink-0 text-brand-700" /><span><span className="block font-medium">{c.label}</span><span className="block text-sm text-stone-600">{c.hint}</span></span>
          </button>
        ))}
      </Card>

      {kind === "INVITE" && via !== "CALL" && (
        <Card className="space-y-2">
          <h2 className="font-semibold">Card</h2>
          <button type="button" aria-pressed={!card} onClick={() => setCardId("")} className={option(!card)}><span className="font-medium">No card</span></button>
          {cards.map((c) => (
            <button key={c.id} type="button" aria-pressed={cardId === c.id} onClick={() => setCardId(c.id)} className={option(cardId === c.id)}>
              <CardPicture card={c} /><span className="min-w-0"><span className="block break-words font-medium">{c.name}</span><span className="block text-sm text-stone-600">{cardKindLabel(c)}</span></span>
            </button>
          ))}
          {canAddCards && <Link href={`/f/${functionId}/invitations/cards`} className="inline-flex min-h-11 items-center text-sm font-semibold text-brand-700">{cards.length ? "Add or remove cards" : "Add a card"}</Link>}
          {written && card?.file && canShare && (
            <Field label="Send the card as">
              <select className={inputCls} value={attach ? "file" : "link"} onChange={(e) => setAttach(e.target.value === "file")}>
                <option value="link">A link in the message (quicker)</option>
                <option value="file">The file itself (you pick the guest in WhatsApp each time)</option>
              </select>
            </Field>
          )}
        </Card>
      )}

      {written && kind !== "PASS" && <p className="px-1 text-sm text-stone-600">{guestLink ? "The guest's private reply link is included." : "The guest's private reply link is not included."} {canAddCards && <Link className="font-medium text-brand-700 underline" href={`/f/${functionId}/settings?tab=rsvp`}>Change the message</Link>}</p>}
      <SaveError error={error} onRetry={retry} onDismiss={() => setError(null)} />
      <Button type="submit" className="min-h-12 w-full" disabled={pending}>{pending ? "Getting the list…" : guest ? "Continue" : "Start"}</Button>
      <p className="px-1 text-center text-sm text-stone-600">Nothing is sent until you press Send yourself.</p>
    </form>
  );
}

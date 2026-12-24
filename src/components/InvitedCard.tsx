"use client";

import { useRouter } from "next/navigation";
import { MessageCircle, Phone, Send } from "lucide-react";
import { CAN_UNDO, NOT_INVITED, VIA_LABEL, inviteLabel, isInvited } from "@/lib/invite-status";
import type { GuestDto } from "@/lib/services/guests";
import type { InviteHistory } from "@/lib/services/invite-flow";
import { api, useAction } from "./api";
import { SaveError, useToast } from "./Feedback";
import { Button, Card, LinkButton, cn } from "./ui";

const linkCls = "inline-flex min-h-11 items-center gap-2 rounded-xl border border-stone-300 bg-white px-4 text-sm font-semibold hover:bg-stone-100";

/** Looks like a button and asks how the guest was invited. */
export function MarkInvitedSelect({ disabled, onPick }: { disabled: boolean; onPick: (via: string | undefined) => void }) {
  return (
    <select aria-label="Mark as invited" value="" disabled={disabled} onChange={(e) => onPick(e.target.value === "OTHER" ? undefined : e.target.value)}
      className="min-h-11 shrink-0 rounded-xl border border-stone-300 bg-white px-3 text-sm font-semibold text-stone-800 hover:bg-stone-100 disabled:text-stone-400">
      <option value="" disabled>Mark as invited</option>
      {(["CALL", "IN_PERSON", "WHATSAPP", "SMS"] as const).map((v) => <option key={v} value={v}>{VIA_LABEL[v]}</option>)}
      <option value="OTHER">Another way</option>
    </select>
  );
}

/** "Invited" is set and undone here, for guests who are called or visited instead of messaged. */
export function MarkInvited({ functionId, guest, onDone }: { functionId: string; guest: Pick<GuestDto, "id" | "name" | "inviteStatus">; onDone: (message: string) => void }) {
  const router = useRouter();
  const { pending, error, setError, run, retry } = useAction();
  const canMark = NOT_INVITED.includes(guest.inviteStatus);
  if (!canMark && !CAN_UNDO.includes(guest.inviteStatus)) return null;
  const mark = (invited: boolean, via?: string) =>
    run(async () => {
      await api(`/api/invitations/mark?functionId=${functionId}`, { body: { guestIds: [guest.id], invited, via } });
      onDone(invited ? `${guest.name} is marked as invited` : `${guest.name} is not marked as invited any more`);
      router.refresh();
    });
  return (
    <>
      {canMark ? <MarkInvitedSelect disabled={pending} onPick={(via) => void mark(true, via)} />
        : <Button type="button" variant="ghost" disabled={pending} onClick={() => void mark(false)}>Undo invited</Button>}
      {error && <div className="basis-full"><SaveError error={error} onRetry={retry} onDismiss={() => setError(null)} /></div>}
    </>
  );
}

export function InvitedCard({ functionId, guest, timeZone, history, canSend }: { functionId: string; guest: GuestDto; timeZone: string; history: InviteHistory; canSend: boolean }) {
  const { toast, toastNode } = useToast();
  const when = guest.invitedAt && new Date(guest.invitedAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone });
  return (
    <Card className="space-y-3">
      <div className="flex flex-wrap items-baseline gap-x-2">
        <h2 className="font-semibold">Invitation</h2>
        <span className={cn("text-sm", isInvited(guest.inviteStatus) ? "font-medium text-brand-800" : "text-stone-600")}>
          {inviteLabel(guest)}{isInvited(guest.inviteStatus) && when && `, ${when}`}
        </span>
      </div>
      <div className="flex flex-wrap gap-2">
        {canSend && guest.planStatus !== "EXCLUDED" && (guest.phoneE164 || guest.whatsappE164) && <LinkButton href={`/f/${functionId}/invitations/send?guest=${guest.id}`}><Send className="size-4" /> {isInvited(guest.inviteStatus) ? "Send again" : "Send invitation"}</LinkButton>}
        {guest.phoneE164 && <a className={linkCls} href={`tel:${guest.phoneE164}`}><Phone className="size-4" /> Call</a>}
        {guest.whatsappE164 && <a className={linkCls} href={`https://wa.me/${guest.whatsappE164.slice(1)}`} target="_blank" rel="noreferrer"><MessageCircle className="size-4" /> WhatsApp</a>}
        {guest.planStatus !== "EXCLUDED" && <MarkInvited functionId={functionId} guest={guest} onDone={toast} />}
      </div>
      {!guest.phoneE164 && !guest.whatsappE164 && <p className="text-sm text-stone-600">No number yet. Add it below when you have it.</p>}
      {history.length > 0 && (
        <details>
          <summary className="min-h-10 cursor-pointer py-2 text-sm font-medium">History ({history.length})</summary>
          <ul className="space-y-2 text-sm">
            {history.map((h) => <li key={h.id}><span className="font-medium">{h.text}</span><span className="block text-stone-600">{new Date(h.at).toLocaleString("en-GB", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone })}{h.by && `, by ${h.by}`}</span></li>)}
          </ul>
        </details>
      )}
      {toastNode}
    </Card>
  );
}

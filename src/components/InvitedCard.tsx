"use client";

import { useRouter } from "next/navigation";
import { MessageCircle, Phone } from "lucide-react";
import { CAN_UNDO, INVITE_LABEL, NOT_INVITED, isInvited } from "@/lib/invite-status";
import type { GuestDto } from "@/lib/services/guests";
import { api, useAction } from "./api";
import { SaveError, useToast } from "./Feedback";
import { Button, Card, cn } from "./ui";

const linkCls = "inline-flex min-h-11 items-center gap-2 rounded-xl border border-stone-300 bg-white px-4 text-sm font-semibold hover:bg-stone-100";

/** "Invited" is set and undone here, for guests who are called or visited instead of messaged. */
export function MarkInvitedButton({ functionId, guest, onDone }: { functionId: string; guest: Pick<GuestDto, "id" | "name" | "inviteStatus">; onDone: (message: string) => void }) {
  const router = useRouter();
  const { pending, error, setError, run, retry } = useAction();
  const canMark = NOT_INVITED.includes(guest.inviteStatus);
  if (!canMark && !CAN_UNDO.includes(guest.inviteStatus)) return null;
  const mark = (invited: boolean) =>
    run(async () => {
      await api(`/api/invitations/mark?functionId=${functionId}`, { body: { guestIds: [guest.id], invited } });
      onDone(invited ? `${guest.name} is marked as invited` : `${guest.name} is not marked as invited any more`);
      router.refresh();
    });
  return (
    <>
      <Button type="button" variant={canMark ? "secondary" : "ghost"} disabled={pending} onClick={() => void mark(canMark)}>
        {canMark ? "Mark as invited" : "Undo invited"}
      </Button>
      {error && <div className="basis-full"><SaveError error={error} onRetry={retry} onDismiss={() => setError(null)} /></div>}
    </>
  );
}

export function InvitedCard({ functionId, guest, timeZone }: { functionId: string; guest: GuestDto; timeZone: string }) {
  const { toast, toastNode } = useToast();
  const when = guest.invitedAt && new Date(guest.invitedAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone });
  return (
    <Card className="space-y-3">
      <div className="flex flex-wrap items-baseline gap-x-2">
        <h2 className="font-semibold">Invitation</h2>
        <span className={cn("text-sm", isInvited(guest.inviteStatus) ? "font-medium text-brand-800" : "text-stone-600")}>
          {INVITE_LABEL[guest.inviteStatus]}{isInvited(guest.inviteStatus) && when && `, ${when}`}
        </span>
      </div>
      <div className="flex flex-wrap gap-2">
        {guest.phoneE164 && <a className={linkCls} href={`tel:${guest.phoneE164}`}><Phone className="size-4" /> Call</a>}
        {guest.whatsappE164 && <a className={linkCls} href={`https://wa.me/${guest.whatsappE164.slice(1)}`} target="_blank" rel="noreferrer"><MessageCircle className="size-4" /> WhatsApp</a>}
        {guest.planStatus !== "EXCLUDED" && <MarkInvitedButton functionId={functionId} guest={guest} onDone={toast} />}
      </div>
      {!guest.phoneE164 && !guest.whatsappE164 && <p className="text-sm text-stone-600">No number yet. Add it below when you have it.</p>}
      {toastNode}
    </Card>
  );
}

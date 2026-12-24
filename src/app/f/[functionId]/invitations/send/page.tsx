import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { ApiError } from "@/lib/http";
import { approvedPageAccess } from "@/lib/page-access";
import { listCards } from "@/lib/services/cards";
import { getGuest } from "@/lib/services/guests";
import { listCategories, listSubFunctions } from "@/lib/services/setup";
import { MESSAGE_KINDS, type MessageKind } from "@/lib/validation";
import { InviteFlow } from "@/components/InviteFlow";
import { Card, LinkButton } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Invite guests" };

export default async function SendPage({ params, searchParams }: {
  params: Promise<{ functionId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { functionId } = await params;
  const access = await approvedPageAccess(functionId);
  if (!access) return null;
  const { fn, perms } = access;
  const sp = await searchParams;
  const get = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const back = <Link href={`/f/${functionId}/invitations`} className="mb-2 inline-flex min-h-11 items-center gap-1 text-sm text-stone-600"><ArrowLeft className="size-4" /> Invitations</Link>;
  if (!fn.isListFinalized || fn.eventStatus === "CANCELLED") {
    return (
      <div className="mx-auto max-w-xl">
        {back}
        <Card className="space-y-3 py-8 text-center">
          <h1 className="text-lg font-semibold">{fn.isListFinalized ? "This event is cancelled" : "Finalize the guest list first"}</h1>
          <p className="text-sm text-stone-600">{fn.isListFinalized ? "No invitations can be sent." : "This keeps anyone from being invited by mistake. You can already mark guests as invited in the guest list."}</p>
          {!fn.isListFinalized && perms.canManageSettings && <LinkButton href={`/f/${functionId}/settings`}>Open settings</LinkButton>}
        </Card>
      </div>
    );
  }
  const [cards, categories, parts, guest] = await Promise.all([
    listCards(access), listCategories(access), listSubFunctions(access),
    get("guest") ? getGuest(access, get("guest")).catch((e) => {
      if (e instanceof ApiError && e.status === 404) notFound();
      throw e;
    }) : null,
  ]);
  const asked = MESSAGE_KINDS.find((k) => k === get("kind"));
  const kinds: MessageKind[] = asked ? [asked] : guest ? ["INVITE"] : ["INVITE", ...(fn.rsvpEnabled ? (["REMINDER"] as const) : []), ...(fn.passEnabled ? (["PASS"] as const) : [])];
  return (
    <div className="mx-auto max-w-xl">
      {back}
      <InviteFlow
        functionId={functionId}
        guest={guest && { id: guest.id, name: guest.name }}
        kinds={kinds}
        initial={{ categoryId: get("category"), cardId: cards.some((c) => c.id === get("card")) ? get("card") : "" }}
        categories={categories.map((c) => ({ id: c.id, name: c.name }))}
        parts={parts.map((p) => ({ id: p.id, name: p.name }))}
        cards={cards}
        canAddCards={perms.isManager}
        guestLink={fn.inviteGuestLink}
      />
    </div>
  );
}

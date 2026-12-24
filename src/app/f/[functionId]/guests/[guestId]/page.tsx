import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { getCareOptions } from "@/lib/care-options";
import { ApiError } from "@/lib/http";
import { approvedPageAccess } from "@/lib/page-access";
import { getGuest } from "@/lib/services/guests";
import { inviteHistory } from "@/lib/services/invite-flow";
import { getRsvpForGuest } from "@/lib/services/rsvp";
import { listCategories, listLocations, listSubFunctions } from "@/lib/services/setup";
import { GuestForm } from "@/components/GuestForm";
import { InvitedCard } from "@/components/InvitedCard";
import { RsvpPanel } from "@/components/RsvpPanel";
import { PageTitle } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function GuestPage({ params }: { params: Promise<{ functionId: string; guestId: string }> }) {
  const { functionId, guestId } = await params;
  const access = await approvedPageAccess(functionId);
  if (!access) return null;
  const guest = await getGuest(access, guestId).catch((e) => {
    if (e instanceof ApiError && e.status === 404) notFound();
    throw e;
  });
  const [subFunctions, categories, locations, care, rsvp, history] = await Promise.all([listSubFunctions(access), listCategories(access), listLocations(access), getCareOptions(access), getRsvpForGuest(access, guestId), inviteHistory(access, guestId)]);
  const canRecord = access.fn.rsvpEnabled && (access.perms.isManager || guest.addedBy.id === access.membership.id);

  return (
    <div className="mx-auto max-w-xl">
      <Link href={`/f/${functionId}`} className="mb-2 inline-flex min-h-11 items-center gap-1 text-sm text-stone-600">
        <ArrowLeft className="size-4" /> Guests
      </Link>
      <PageTitle>{guest.name}</PageTitle>
      <div className="mb-4"><InvitedCard functionId={functionId} guest={guest} timeZone={access.fn.timeZone} history={history} canSend={access.fn.isListFinalized && access.fn.eventStatus !== "CANCELLED"} /></div>
      {(canRecord || rsvp.messages.length > 0) && <div className="mb-4"><RsvpPanel key={rsvp.at ?? "none"} functionId={functionId} guestId={guestId} data={rsvp} canRecord={canRecord} /></div>}
      <GuestForm
        functionId={functionId}
        defaultCountryCode={access.fn.defaultCountryCode}
        kidsAgeLimit={access.fn.kidsAgeLimit}
        subFunctions={subFunctions.map((s) => ({ id: s.id, name: s.name, isMain: s.isMain }))}
        categories={categories.map((c) => ({ id: c.id, name: c.name }))}
        locations={locations.map((l) => ({ id: l.id, name: l.name }))}
        guest={guest}
        canVerify={access.perms.canVerify}
        canDelete={access.perms.isManager}
        care={care}
      />
    </div>
  );
}

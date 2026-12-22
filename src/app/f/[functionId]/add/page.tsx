import { approvedPageAccess } from "@/lib/page-access";
import { listCategories, listLocations, listSubFunctions } from "@/lib/services/setup";
import { countWaiting } from "@/lib/services/requests";
import { AddOptions } from "@/components/AddOptions";
import { GuestForm } from "@/components/GuestForm";
import { PageTitle } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Add guest" };

export default async function AddGuestPage({ params }: { params: Promise<{ functionId: string }> }) {
  const { functionId } = await params;
  const access = await approvedPageAccess(functionId);
  if (!access) return null;
  const [subFunctions, categories, locations, waiting] = await Promise.all([listSubFunctions(access), listCategories(access), listLocations(access), countWaiting(access)]);
  const blocked = access.fn.isListFinalized && access.membership.role === "CONTRIBUTOR" ? "The list is finalized. Ask the organiser." : null;

  return (
    <div className="mx-auto max-w-xl">
      <PageTitle>Add guest</PageTitle>
      {!blocked && <AddOptions functionId={functionId} isManager={access.perms.isManager} waiting={waiting} />}
      <GuestForm
        functionId={functionId}
        defaultCountryCode={access.fn.defaultCountryCode}
        kidsAgeLimit={access.fn.kidsAgeLimit}
        subFunctions={subFunctions.map((s) => ({ id: s.id, name: s.name, isMain: s.isMain }))}
        categories={categories.map((c) => ({ id: c.id, name: c.name }))}
        locations={locations.map((l) => ({ id: l.id, name: l.name }))}
        canVerify={access.perms.canVerify}
        canDelete={false}
        blockedMessage={blocked}
      />
    </div>
  );
}

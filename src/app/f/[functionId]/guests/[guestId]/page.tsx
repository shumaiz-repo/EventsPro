import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { ApiError } from "@/lib/http";
import { approvedPageAccess } from "@/lib/page-access";
import { getGuest } from "@/lib/services/guests";
import { listCategories, listLocations, listSubFunctions } from "@/lib/services/setup";
import { GuestForm } from "@/components/GuestForm";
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
  const [subFunctions, categories, locations] = await Promise.all([listSubFunctions(access), listCategories(access), listLocations(access)]);

  return (
    <div className="mx-auto max-w-xl">
      <Link href={`/f/${functionId}`} className="mb-2 inline-flex min-h-11 items-center gap-1 text-sm text-stone-600">
        <ArrowLeft className="size-4" /> Guests
      </Link>
      <PageTitle>{guest.name}</PageTitle>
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
      />
    </div>
  );
}

import Link from "next/link";
import { Upload } from "lucide-react";
import { approvedPageAccess } from "@/lib/page-access";
import { listCategories, listLocations, listSubFunctions } from "@/lib/services/setup";
import { GuestForm } from "@/components/GuestForm";
import { PageTitle } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Add guest" };

export default async function AddGuestPage({ params }: { params: Promise<{ functionId: string }> }) {
  const { functionId } = await params;
  const access = await approvedPageAccess(functionId);
  if (!access) return null;
  const [subFunctions, categories, locations] = await Promise.all([listSubFunctions(access), listCategories(access), listLocations(access)]);
  const blocked = access.fn.isListFinalized && access.membership.role === "CONTRIBUTOR" ? "The list is finalized. Ask the organiser." : null;

  return (
    <div className="mx-auto max-w-xl">
      <PageTitle
        action={
          <Link href={`/f/${functionId}/import`} className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-brand-700">
            <Upload className="size-4" /> Import a list
          </Link>
        }
      >
        Add guest
      </PageTitle>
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

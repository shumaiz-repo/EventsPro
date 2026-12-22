import { prisma } from "@/lib/db";
import { getEntitlement } from "@/lib/entitlements";
import { approvedPageAccess } from "@/lib/page-access";
import { filtersFrom, listGuests } from "@/lib/services/guests";
import { countWaiting } from "@/lib/services/requests";
import { listCategories, listLocations, listSubFunctions } from "@/lib/services/setup";
import { GuestListView } from "@/components/GuestListView";

export const dynamic = "force-dynamic";

export default async function GuestsPage({
  params,
  searchParams,
}: {
  params: Promise<{ functionId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { functionId } = await params;
  const access = await approvedPageAccess(functionId);
  if (!access) return null;
  const filters = filtersFrom(await searchParams);
  const [guests, subFunctions, categories, locations, ent, members, waiting] = await Promise.all([
    listGuests(access, filters),
    listSubFunctions(access),
    listCategories(access),
    listLocations(access),
    getEntitlement(prisma, functionId),
    access.perms.canBrowseAll
      ? prisma.membership.findMany({ where: { functionId, status: { not: "PENDING" } }, select: { id: true, displayName: true }, orderBy: { displayName: "asc" } })
      : Promise.resolve([]),
    countWaiting(access),
  ]);

  return (
    <GuestListView
      functionId={functionId}
      guests={guests}
      filters={filters}
      subFunctions={subFunctions.map((s) => ({ id: s.id, name: s.name }))}
      categories={categories.map((c) => ({ id: c.id, name: c.name }))}
      locations={locations.map((l) => ({ id: l.id, name: l.name }))}
      members={members}
      waiting={waiting}
      perms={access.perms}
      canExport={access.perms.isManager && ent.features.has("EXPORT")}
    />
  );
}

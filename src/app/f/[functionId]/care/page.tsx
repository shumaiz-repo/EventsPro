import { prisma } from "@/lib/db";
import { getEntitlement } from "@/lib/entitlements";
import { approvedPageAccess } from "@/lib/page-access";
import { listArrangements } from "@/lib/services/care";
import { CareBoard } from "@/components/CareBoard";
import { InviteTabs } from "@/components/InviteTabs";
import { Card } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Special guests" };

export default async function CarePage({ params }: { params: Promise<{ functionId: string }> }) {
  const { functionId } = await params;
  const access = await approvedPageAccess(functionId);
  if (!access) return null;
  if (!(await getEntitlement(prisma, functionId)).features.has("SPECIAL_CARE")) {
    return <Card className="text-center text-stone-600">Special guest care is not part of this event&apos;s plan.</Card>;
  }
  const manager = access.perms.isManager;
  const [items, members, special] = await Promise.all([
    listArrangements(access),
    manager ? prisma.membership.findMany({ where: { functionId, status: "APPROVED" }, select: { id: true, displayName: true }, orderBy: { displayName: "asc" } }) : [],
    manager ? prisma.guest.findMany({ where: { functionId, deletedAt: null, isSpecial: true, planStatus: { not: "EXCLUDED" } }, select: { id: true, name: true }, orderBy: { name: "asc" } }) : [],
  ]);
  return (
    <div className="mx-auto max-w-3xl">
      <InviteTabs access={access} active="care" />
      <CareBoard functionId={functionId} me={access.membership.id} isManager={manager} items={items} members={members} special={special} />
    </div>
  );
}

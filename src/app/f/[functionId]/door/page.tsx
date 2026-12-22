import { prisma } from "@/lib/db";
import { getEntitlement } from "@/lib/entitlements";
import { approvedPageAccess } from "@/lib/page-access";
import { doorView } from "@/lib/services/checkin";
import { DoorList } from "@/components/DoorList";
import { InviteTabs } from "@/components/InviteTabs";
import { Card } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Check-in" };

export default async function DoorPage({ params, searchParams }: {
  params: Promise<{ functionId: string }>;
  searchParams: Promise<{ part?: string; q?: string; pass?: string }>;
}) {
  const { functionId } = await params;
  const access = await approvedPageAccess(functionId);
  if (!access) return null;
  if (!access.perms.canCheckIn) return <Card className="text-center text-stone-600">Ask the organiser to let you check guests in.</Card>;
  if (!(await getEntitlement(prisma, functionId)).features.has("ENTRY_PASS")) {
    return <Card className="text-center text-stone-600">Entry passes are not part of this event&apos;s plan.</Card>;
  }
  const { part, q, pass } = await searchParams;
  const view = await doorView(access, { subFunctionId: part, q, pass });
  return (
    <div className="mx-auto max-w-xl">
      <InviteTabs access={access} active="door" />
      <DoorList key={`${view.part.id}-${pass ?? ""}`} functionId={functionId} view={view} q={q ?? ""} pass={pass ?? null} />
    </div>
  );
}

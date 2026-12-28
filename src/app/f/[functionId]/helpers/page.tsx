import { HelperManager } from "@/components/HelperManager";
import { Card, PageTitle } from "@/components/ui";
import { approvedPageAccess } from "@/lib/page-access";
import { listHelpers } from "@/lib/services/helper-invites";

export const dynamic = "force-dynamic";
export const metadata = { title: "Helpers" };

/** Function managers have no Settings page, so they invite helpers here. */
export default async function HelpersPage({ params }: { params: Promise<{ functionId: string }> }) {
  const { functionId } = await params;
  const access = await approvedPageAccess(functionId);
  if (!access) return null;
  if (!access.perms.isManager) return <Card className="text-center text-stone-600">Only the organiser and function managers can invite helpers.</Card>;
  return (
    <>
      <PageTitle>Helpers</PageTitle>
      <HelperManager functionId={functionId} data={await listHelpers(access)} />
    </>
  );
}

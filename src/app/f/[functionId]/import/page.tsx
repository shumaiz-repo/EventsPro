import { approvedPageAccess } from "@/lib/page-access";
import { ImportWizard } from "@/components/ImportWizard";
import { Card, PageTitle } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Import guests" };

export default async function ImportPage({ params }: { params: Promise<{ functionId: string }> }) {
  const { functionId } = await params;
  const access = await approvedPageAccess(functionId);
  if (!access) return null;
  if (access.fn.isListFinalized && access.membership.role === "CONTRIBUTOR") {
    return <Card className="mx-auto max-w-xl text-center text-stone-600">The list is finalized. Ask the organiser.</Card>;
  }
  return (
    <div className="mx-auto max-w-4xl">
      <PageTitle>Import guests</PageTitle>
      <ImportWizard functionId={functionId} />
    </div>
  );
}

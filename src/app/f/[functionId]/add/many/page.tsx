import { approvedPageAccess } from "@/lib/page-access";
import { getEventLists } from "@/lib/event-lists";
import { AddMany } from "@/components/AddMany";
import { Card, PageTitle } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Add several guests" };

export default async function AddManyPage({ params }: { params: Promise<{ functionId: string }> }) {
  const access = await approvedPageAccess((await params).functionId);
  if (!access) return null;
  if (access.fn.isListFinalized && access.membership.role === "CONTRIBUTOR") {
    return <Card className="mx-auto max-w-xl text-center text-stone-600">The list is finalized. Ask the organiser.</Card>;
  }
  return (
    <div className="mx-auto max-w-2xl">
      <PageTitle>Add several guests</PageTitle>
      <AddMany lists={await getEventLists(access)} />
    </div>
  );
}

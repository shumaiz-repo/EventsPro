import { approvedPageAccess } from "@/lib/page-access";
import { getEventLists } from "@/lib/event-lists";
import { listSelfAddLinks, listWaiting } from "@/lib/services/requests";
import { SelfAddManager } from "@/components/SelfAddManager";
import { Card, PageTitle } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Families add themselves" };

export default async function RequestsPage({ params }: { params: Promise<{ functionId: string }> }) {
  const access = await approvedPageAccess((await params).functionId);
  if (!access) return null;
  if (!access.perms.isManager) {
    return <Card className="mx-auto max-w-xl text-center text-stone-600">Only the organiser and managers can use this page.</Card>;
  }
  const [lists, links, waiting] = await Promise.all([getEventLists(access), listSelfAddLinks(access), listWaiting(access)]);
  return (
    <div className="mx-auto max-w-2xl">
      <PageTitle>Families add themselves</PageTitle>
      <p className="-mt-2 mb-6 text-stone-600">Share a link in a WhatsApp group. Each family fills in its own details, and nobody joins the guest list until you add them.</p>
      <SelfAddManager lists={lists} functionName={access.fn.name} links={links} waiting={waiting} />
    </div>
  );
}

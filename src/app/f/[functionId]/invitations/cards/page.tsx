import { approvedPageAccess } from "@/lib/page-access";
import { MAX_CARDS, listCards } from "@/lib/services/cards";
import { CardManager } from "@/components/CardManager";
import { InviteTabs } from "@/components/InviteTabs";
import { PageTitle } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Invitation cards" };

export default async function CardsPage({ params }: { params: Promise<{ functionId: string }> }) {
  const { functionId } = await params;
  const access = await approvedPageAccess(functionId);
  if (!access) return null;
  return (
    <div className="mx-auto max-w-xl">
      <InviteTabs access={access} active="cards" />
      <PageTitle>Invitation cards</PageTitle>
      <CardManager functionId={functionId} cards={await listCards(access)} canManage={access.perms.isManager} max={MAX_CARDS} />
    </div>
  );
}

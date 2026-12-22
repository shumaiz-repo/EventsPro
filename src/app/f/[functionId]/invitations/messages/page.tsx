import { approvedPageAccess } from "@/lib/page-access";
import { listMessages } from "@/lib/services/invitations";
import { senderReady } from "@/lib/services/whatsapp";
import { InviteTabs } from "@/components/InviteTabs";
import { MessageInbox } from "@/components/MessageInbox";
import { Card } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Messages" };

export default async function MessagesPage({ params }: { params: Promise<{ functionId: string }> }) {
  const { functionId } = await params;
  const access = await approvedPageAccess(functionId);
  if (!access) return null;
  if (!access.perms.isManager) return <Card className="text-center text-stone-600">Only managers can read guest messages.</Card>;
  const [messages, connected] = await Promise.all([listMessages(access), senderReady(functionId)]);
  return (
    <div className="mx-auto max-w-3xl">
      <InviteTabs access={access} active="messages" />
      <MessageInbox functionId={functionId} messages={messages} connected={connected} />
    </div>
  );
}

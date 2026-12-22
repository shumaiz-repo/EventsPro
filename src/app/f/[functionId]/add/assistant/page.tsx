import { AI_PROVIDERS } from "@/lib/ai-options";
import { approvedPageAccess } from "@/lib/page-access";
import { getEventLists } from "@/lib/event-lists";
import { assistantState } from "@/lib/services/assistant";
import { AssistantChat } from "@/components/AssistantChat";
import { Card, LinkButton, PageTitle } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Assistant" };

export default async function AssistantPage({ params }: { params: Promise<{ functionId: string }> }) {
  const access = await approvedPageAccess((await params).functionId);
  if (!access) return null;
  const state = assistantState(access);
  const closed = access.fn.isListFinalized && access.membership.role === "CONTRIBUTOR";
  return (
    <div className="mx-auto max-w-2xl">
      <PageTitle>Assistant</PageTitle>
      {closed ? (
        <Card className="text-center text-stone-600">The list is finalized. Ask the organiser.</Card>
      ) : state === "READY" ? (
        <AssistantChat lists={await getEventLists(access)} provider={access.fn.aiProvider} />
      ) : (
        <Card className="space-y-3 text-stone-700">
          <p>
            {state === "OFF"
              ? access.perms.canManageSettings
                ? "The assistant is turned off for this event. You can turn it on in Settings."
                : "The assistant is turned off for this event. Ask the organiser to turn it on."
              : `${AI_PROVIDERS[access.fn.aiProvider].label} is not set up on this site yet. It needs an API key, which the README explains.`}
          </p>
          <div className="flex flex-wrap gap-2">
            {access.perms.canManageSettings && <LinkButton href={`/f/${access.fn.id}/settings`}>Open settings</LinkButton>}
            <LinkButton variant="secondary" href={`/f/${access.fn.id}/add/many`}>Paste a list instead</LinkButton>
          </div>
        </Card>
      )}
    </div>
  );
}

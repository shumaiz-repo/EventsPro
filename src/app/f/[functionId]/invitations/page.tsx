import { approvedPageAccess } from "@/lib/page-access";
import { inviteFiltersFrom, listInvitations } from "@/lib/services/invitations";
import { inviteOverview } from "@/lib/services/invite-flow";
import { rsvpSummary } from "@/lib/services/rsvp";
import { senderReady } from "@/lib/services/whatsapp";
import { InviteList } from "@/components/InviteList";
import { InviteOverview } from "@/components/InviteOverview";
import { InviteTabs } from "@/components/InviteTabs";
import { Card, LinkButton } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Invitations" };

export default async function InvitationsPage({ params, searchParams }: {
  params: Promise<{ functionId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { functionId } = await params;
  const access = await approvedPageAccess(functionId);
  if (!access) return null;
  const { fn, perms } = access;
  const [summary, overview] = await Promise.all([rsvpSummary(access), inviteOverview(access)]);
  const replied = summary.total.YES + summary.total.NO + summary.total.MAYBE;
  const filters = inviteFiltersFrom(await searchParams);
  const canSend = fn.isListFinalized && fn.eventStatus !== "CANCELLED";
  const [list, connected] = canSend ? await Promise.all([listInvitations(access, filters), senderReady(functionId)]) : [null, false];

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <InviteTabs access={access} active="invitations" />
      {overview.total > 0 && <InviteOverview functionId={functionId} data={overview} canSend={canSend} />}
      {((canSend && fn.rsvpEnabled) || replied > 0) && (
        <Card className="space-y-4">
          <dl className="grid grid-cols-4 gap-2">
            {([["Coming", summary.total.YES], ["Not sure", summary.total.MAYBE], ["Not coming", summary.total.NO], ["No reply", summary.total.PENDING]] as const).map(([label, n]) => (
              <div key={label} className="flex flex-col-reverse"><dt className="text-xs text-stone-500 sm:text-sm">{label}</dt><dd className="text-2xl font-bold tabular-nums">{n}</dd></div>
            ))}
          </dl>
          {summary.total.YES > 0 && (
            <div className="border-t border-stone-100 pt-3 text-sm">
              <p className="font-medium">{summary.total.people} people confirmed</p>
              {summary.parts.length > 1 && (
                <ul className="mt-1 text-stone-600">{summary.parts.map((p) => <li key={p.id} className="flex justify-between gap-3"><span>{p.name}</span><span className="tabular-nums">{p.people}</span></li>)}</ul>
              )}
              {summary.food.length > 0 && <p className="mt-2 text-stone-700">Food: {summary.food.map(([k, n]) => `${n} ${k}`).join(", ")}</p>}
              {summary.allergies.length > 0 && <p className="mt-1 text-stone-700">Allergies: {summary.allergies.join("; ")}</p>}
              <p className="mt-2 text-xs text-stone-500">When a guest has not given a number, the expected headcount is used.</p>
            </div>
          )}
        </Card>
      )}
      {fn.eventStatus === "CANCELLED" ? (
        <Card className="text-stone-700">This event is cancelled, so no invitations can be sent.</Card>
      ) : !list ? (
        <Card className="space-y-3 py-8 text-center">
          <h2 className="text-lg font-semibold">Finalize the guest list first</h2>
          <p className="mx-auto max-w-md text-sm text-stone-600">Invitations open once the organiser has finalized the list. Each helper can then invite the guests they added. You can already mark guests as invited in the guest list.</p>
          {perms.canManageSettings && <LinkButton href={`/f/${functionId}/settings`}>Open settings</LinkButton>}
        </Card>
      ) : (
        <InviteList key={`${filters.show}-${filters.page}-${filters.q ?? ""}`} functionId={functionId} list={list} filters={filters} canBulk={perms.isManager && connected} showLink={fn.inviteGuestLink} replies={fn.rsvpEnabled} />
      )}
    </div>
  );
}

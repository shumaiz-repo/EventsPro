import Link from "next/link";
import { Send } from "lucide-react";
import { VIA_LABEL } from "@/lib/invite-status";
import type { InviteOverviewData } from "@/lib/services/invite-flow";
import { Card, LinkButton } from "./ui";

function Bar({ invited, total }: { invited: number; total: number }) {
  return <div aria-hidden className="mt-1 h-2 overflow-hidden rounded-full bg-stone-100"><div className="h-full rounded-full bg-brand-600" style={{ width: `${total ? (invited / total) * 100 : 0}%` }} /></div>;
}

/** Where the inviting stands. Shown before the list is final too, because people start phoning early. */
export function InviteOverview({ functionId, data, canSend }: { functionId: string; data: InviteOverviewData; canSend: boolean }) {
  const list = `/f/${functionId}`;
  const send = `/f/${functionId}/invitations/send`;
  const via = [...Object.entries(VIA_LABEL).map(([k, label]) => [label, data.via[k as keyof typeof data.via]] as const), ["Marked, no channel given", data.via.OTHER] as const].filter(([, n]) => n > 0);
  return (
    <Card className="space-y-4">
      <div>
        <h1 className="text-lg font-semibold">{data.invited} of {data.total} invited</h1>
        <Bar invited={data.invited} total={data.total} />
      </div>
      <dl className="divide-y divide-stone-100 text-sm">
        {via.map(([label, n]) => <div key={label} className="flex justify-between gap-3 py-2"><dt className="text-stone-600">{label}</dt><dd className="font-medium tabular-nums">{n}</dd></div>)}
        <div className="flex justify-between gap-3 py-2"><dt><Link className="text-brand-700 underline" href={`${list}?show=NOT_INVITED`}>Not invited yet</Link></dt><dd className="font-medium tabular-nums">{data.notInvited}</dd></div>
        {data.noNumber > 0 && <div className="flex justify-between gap-3 py-2 text-amber-800"><dt>Of these, without a number</dt><dd className="font-medium tabular-nums">{data.noNumber}</dd></div>}
        {data.failed > 0 && <div className="flex justify-between gap-3 py-2 text-red-700"><dt>Of these, message not delivered</dt><dd className="font-medium tabular-nums">{data.failed}</dd></div>}
      </dl>
      {canSend && data.notInvited > 0 && <LinkButton href={send} className="w-full"><Send className="size-4" /> Invite guests</LinkButton>}
      {data.categories.length > 1 && (
        <details>
          <summary className="min-h-10 cursor-pointer py-2 text-sm font-semibold">By category</summary>
          <ul className="space-y-3 text-sm">
            {data.categories.map((c) => (
              <li key={c.id ?? "none"}>
                <div className="flex items-center justify-between gap-3">
                  <span className="min-w-0 break-words">{c.name}</span>
                  <span className="flex shrink-0 items-center gap-3"><span className="tabular-nums text-stone-600">{c.invited} of {c.total}</span>
                    {canSend && c.invited < c.total && <Link className="inline-flex min-h-10 items-center font-semibold text-brand-700" href={`${send}?category=${c.id ?? "none"}`} aria-label={`Invite ${c.name}`}>Invite</Link>}
                  </span>
                </div>
                <Bar {...c} />
              </li>
            ))}
          </ul>
        </details>
      )}
      {data.helpers.length > 1 && (
        <details>
          <summary className="min-h-10 cursor-pointer py-2 text-sm font-semibold">By who added the guest</summary>
          <ul className="space-y-3 text-sm">
            {data.helpers.map((h) => <li key={h.id}><div className="flex justify-between gap-3"><span className="min-w-0 break-words">{h.name}</span><span className="shrink-0 tabular-nums text-stone-600">{h.invited} of {h.total}</span></div><Bar {...h} /></li>)}
          </ul>
        </details>
      )}
    </Card>
  );
}

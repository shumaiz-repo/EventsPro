import Link from "next/link";
import { BookUser, FileSpreadsheet, MessageCircle, Users } from "lucide-react";
import { Badge } from "./ui";

/** Faster ways to add than typing one guest at a time. */
export function AddOptions({ functionId, isManager, waiting }: { functionId: string; isManager: boolean; waiting: number }) {
  const base = `/f/${functionId}`;
  const items = [
    { href: `${base}/add/many`, icon: BookUser, title: "Contacts or list", show: true },
    { href: `${base}/add/assistant`, icon: MessageCircle, title: "Ask the assistant", show: true },
    { href: `${base}/add/requests`, icon: Users, title: "Families add themselves", show: isManager, badge: waiting },
    { href: `${base}/import`, icon: FileSpreadsheet, title: "Excel or CSV", show: true },
  ].filter((i) => i.show);
  return (
    <nav aria-label="Other ways to add" className="mb-5 grid grid-cols-2 gap-2">
      {items.map((i) => (
        <Link key={i.href} href={i.href} className="flex min-h-14 items-center gap-2.5 rounded-2xl border border-stone-200 bg-white px-3 py-2 text-sm font-semibold shadow-sm transition-colors hover:border-brand-600">
          <i.icon className="size-5 shrink-0 text-brand-700" />
          <span className="min-w-0 flex-1">{i.title}</span>
          {!!i.badge && <Badge tone="amber">{i.badge}</Badge>}
        </Link>
      ))}
    </nav>
  );
}

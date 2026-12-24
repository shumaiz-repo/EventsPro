import Link from "next/link";
import type { Access } from "@/lib/access";
import { prisma } from "@/lib/db";
import { getEntitlement } from "@/lib/entitlements";
import { countUnread } from "@/lib/services/invitations";
import { cn } from "./ui";

/** The pages around invitations. Each person sees the ones they can use. */
export async function InviteTabs({ access, active }: { access: Access; active: "invitations" | "cards" | "messages" | "care" | "door" }) {
  const [ent, unread] = await Promise.all([getEntitlement(prisma, access.fn.id), countUnread(access)]);
  const base = `/f/${access.fn.id}`;
  const tabs = [
    { key: "invitations", href: `${base}/invitations`, label: "Invitations", show: true },
    { key: "cards", href: `${base}/invitations/cards`, label: "Cards", show: true },
    { key: "messages", href: `${base}/invitations/messages`, label: unread ? `Messages (${unread})` : "Messages", show: access.perms.isManager },
    { key: "care", href: `${base}/care`, label: "Special guests", show: ent.features.has("SPECIAL_CARE") },
    { key: "door", href: `${base}/door`, label: "Check-in", show: access.perms.canCheckIn && ent.features.has("ENTRY_PASS") },
  ].filter((t) => t.show);
  return (
    <nav className="no-print -mx-4 mb-4 flex gap-1 overflow-x-auto px-4 pb-1">
      {tabs.map((t) => (
        <Link key={t.key} href={t.href} aria-current={active === t.key ? "page" : undefined} className={cn("shrink-0 rounded-full px-4 py-2 text-sm font-medium", active === t.key ? "bg-brand-700 text-white" : "bg-white text-stone-700 ring-1 ring-stone-200")}>
          {t.label}
        </Link>
      ))}
    </nav>
  );
}

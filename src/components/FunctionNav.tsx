"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BarChart3, List, Mail, Settings, UserPlus, Users } from "lucide-react";
import type { Perms } from "@/lib/access";
import { cn } from "./ui";

export function FunctionNav({ functionId, perms, variant }: { functionId: string; perms: Perms; variant: "top" | "bottom" }) {
  const path = usePathname();
  const base = `/f/${functionId}`;
  const items = [
    { href: base, label: "Guests", icon: List, show: true },
    { href: `${base}/add`, label: "Add", icon: UserPlus, show: true },
    { href: `${base}/invitations`, label: "Invites", icon: Mail, show: true },
    { href: `${base}/report`, label: "Report", icon: BarChart3, show: perms.canSeeReport },
    // The organiser has the same page as a tab in Settings.
    { href: `${base}/helpers`, label: "Helpers", icon: Users, show: perms.isManager && !perms.canManageSettings },
    { href: `${base}/settings`, label: "Settings", icon: Settings, show: perms.canManageSettings },
  ].filter((i) => i.show);
  const active = (href: string) => {
    if (href === base) return path === base || path.startsWith(`${base}/guests`);
    // Special guests and check-in are tabs of the invitations page.
    if (href.endsWith("/invitations")) return ["invitations", "care", "door"].some((p) => path.startsWith(`${base}/${p}`));
    return path.startsWith(href);
  };

  if (variant === "top") {
    return (
      <nav className="hidden gap-1 md:flex">
        {items.map((i) => (
          <Link key={i.href} href={i.href} className={cn("inline-flex min-h-10 items-center gap-1.5 rounded-lg px-3 text-sm font-medium", active(i.href) ? "bg-brand-50 text-brand-800" : "text-stone-600 hover:bg-stone-100")}>
            <i.icon className="size-4" /> {i.label}
          </Link>
        ))}
      </nav>
    );
  }
  return (
    <nav className="no-print fixed inset-x-0 bottom-0 z-30 border-t border-stone-200 bg-white pb-[env(safe-area-inset-bottom)] md:hidden">
      <div className="mx-auto flex max-w-md">
        {items.map((i) => (
          <Link key={i.href} href={i.href} className={cn("flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-xs font-medium", active(i.href) ? "text-brand-700" : "text-stone-500")}>
            <i.icon className="size-5" />
            {i.label}
          </Link>
        ))}
      </div>
    </nav>
  );
}

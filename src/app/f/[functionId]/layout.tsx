import Link from "next/link";
import { Lock } from "lucide-react";
import { getPageAccess } from "@/lib/page-access";
import { FunctionNav } from "@/components/FunctionNav";
import { LogoMark } from "@/components/Logo";
import { PendingScreen } from "@/components/PendingScreen";
import { Card } from "@/components/ui";

const ROLE_LABEL = { SUPER_ADMIN: "Super Admin", OWNER: "Organiser", FUNCTION_MANAGER: "Function Manager", CONTRIBUTOR: "Contributor" } as const;

export default async function FunctionLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ functionId: string }>;
}) {
  const { functionId } = await params;
  const access = await getPageAccess(functionId);

  if (access === "BLOCKED") {
    return (
      <main className="mx-auto max-w-md px-5 py-16">
        <Card className="text-center">
          <h1 className="text-lg font-semibold">Your access to this function has been blocked.</h1>
          <p className="mt-2 text-sm text-stone-600">Contact the organiser if you think this is a mistake.</p>
          <Link href="/" className="mt-4 inline-block text-sm font-semibold text-brand-700">
            Back to your functions
          </Link>
        </Card>
      </main>
    );
  }

  const { fn, membership, perms } = access;
  if (membership.status === "PENDING") {
    return <PendingScreen functionId={fn.id} functionName={fn.name} displayName={membership.displayName} />;
  }

  return (
    <div className="min-h-dvh pb-24 md:pb-8">
      <header className="no-print sticky top-0 z-30 border-b border-stone-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3">
          <Link href="/" aria-label="All functions" title="All functions" className="rounded-xl">
            <LogoMark className="size-9" />
          </Link>
          <div className="min-w-0 flex-1">
            <div className="truncate font-semibold">{fn.name}</div>
            <div className="text-xs text-stone-500">
              {membership.displayName === ROLE_LABEL[membership.role] ? membership.displayName : `${membership.displayName}, ${ROLE_LABEL[membership.role]}`}
            </div>
          </div>
          <FunctionNav functionId={fn.id} perms={perms} variant="top" />
        </div>
        {fn.isListFinalized && (
          <div className="flex items-center justify-center gap-2 bg-amber-100 px-4 py-1.5 text-sm text-amber-900">
            <Lock className="size-4" /> The list is finalized.
            {membership.role === "CONTRIBUTOR" && " New guests can only be added by the organiser."}
          </div>
        )}
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6">{children}</main>
      <FunctionNav functionId={fn.id} perms={perms} variant="bottom" />
    </div>
  );
}

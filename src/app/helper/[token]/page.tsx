import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { HelperLink } from "@/components/HelperLink";
import { HelperSignIn } from "@/components/HelperSignIn";
import { LegalLinks } from "@/components/Legal";
import { Logo } from "@/components/Logo";
import { Card } from "@/components/ui";
import { HELPER_COOKIE, getHelperPage } from "@/lib/services/helper-invites";
import { getCurrentUser } from "@/lib/session";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Help with the guest list", robots: { index: false } };

export default async function HelperPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ key?: string | string[] }> }) {
  const { token } = await params;
  const { key } = await searchParams;
  const linkKey = typeof key === "string" ? key : undefined;
  const [page, user] = await Promise.all([getHelperPage(token, (await cookies()).get(HELPER_COOKIE)?.value, linkKey), getCurrentUser()]);
  if (page && user && user.id === page.userId) redirect(`/f/${page.functionId}`);

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-5 py-10">
      <Logo className="mb-6 self-center" />
      <Card className="space-y-5 p-6">
        {!page ? (
          <>
            <h1 className="text-xl font-bold">This invitation no longer works.</h1>
            <p className="text-stone-600">Ask the person who sent it to invite you again.</p>
          </>
        ) : (
          <>
            <div>
              <p className="text-stone-600">Hello {page.name}, please help with the guest list for</p>
              <h1 className="text-balance text-2xl font-bold">{page.eventName}</h1>
            </div>
            {user && (
              <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
                You are signed in as {user.email ?? user.name}. If you continue, this browser changes to {page.name}.
              </p>
            )}
            {page.linkWorks && linkKey ? (
              <HelperLink token={token} linkKey={linkKey} askFirst={!!user} />
            ) : page.ready ? (
              <HelperSignIn token={token} phoneEnding={page.phoneEnding} started={page.started} />
            ) : (
              <p className="rounded-xl bg-amber-50 p-3 text-amber-900">WhatsApp is not connected for this event right now. Please tell the organiser.</p>
            )}
          </>
        )}
      </Card>
      <LegalLinks className="mt-6" />
    </main>
  );
}

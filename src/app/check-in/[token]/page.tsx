import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireAccess } from "@/lib/access";
import { ApiError } from "@/lib/http";
import { getCurrentUser } from "@/lib/session";
import { passEvent } from "@/lib/services/checkin";
import { Logo } from "@/components/Logo";
import { Card, LinkButton } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Entry pass", robots: { index: false, follow: false } };

/** Where a scanned pass leads. The door team goes on to check-in; anyone else learns nothing about the guest. */
export default async function PassPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const user = await getCurrentUser();
  if (user) {
    const functionId = await passEvent(token);
    const access = functionId
      ? await requireAccess(functionId, { user }).catch((e) => {
          if (e instanceof ApiError) return null;
          throw e;
        })
      : null;
    if (access?.perms.canCheckIn) redirect(`/f/${functionId}/door?pass=${encodeURIComponent(token)}`);
  }
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-5 py-10">
      <Logo className="mb-6 self-center" />
      <Card className="space-y-3 p-6">
        <h1 className="text-xl font-bold">This is an entry pass.</h1>
        <p className="text-stone-600">Guests: show the code to the team at the entrance.</p>
        <p className="text-stone-600">
          {user ? "Door team: this pass is not for an event where you can check guests in." : "Door team: sign in on this phone, then scan the code again."}
        </p>
        {!user && <LinkButton href="/">Sign in</LinkButton>}
      </Card>
    </main>
  );
}

import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { getInvitePreview } from "@/lib/services/members";
import { joinAction } from "@/app/actions";
import { Logo } from "@/components/Logo";
import { SignInPanel } from "@/components/SignInPanel";
import { Button, Card } from "@/components/ui";

export const dynamic = "force-dynamic";

const ROLE_LABEL: Record<string, string> = { FUNCTION_MANAGER: "Function Manager", CONTRIBUTOR: "Contributor" };

export default async function JoinPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const { token } = await params;
  const { error } = await searchParams;
  const [preview, user] = await Promise.all([getInvitePreview(token), getCurrentUser()]);

  if (user && preview.state !== "INVALID") {
    const existing = await prisma.membership.findUnique({
      where: { functionId_userId: { functionId: preview.functionId, userId: user.id } },
    });
    if (existing || user.isSuperAdmin) redirect(`/f/${preview.functionId}`);
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-5 py-10">
      <Logo className="mb-6 self-center" />
      <Card className="space-y-4 p-6">
        {!preview.valid || error ? (
          <>
            <h1 className="text-xl font-bold">This invite link is no longer valid.</h1>
            <p className="text-stone-600">Ask the organiser to send you a new link.</p>
          </>
        ) : (
          <>
            <div>
              <p className="text-sm text-stone-500">You are invited to help plan</p>
              <h1 className="text-2xl font-bold">{preview.functionName}</h1>
              <p className="mt-1 text-sm text-stone-600">
                as a {ROLE_LABEL[preview.role] ?? preview.role}
                {preview.requiresApproval && ". The organiser will approve you after you join."}
              </p>
            </div>
            {user?.email ? (
              <form action={joinAction}>
                <input type="hidden" name="token" value={token} />
                <p className="mb-3 text-sm text-stone-600">Signed in as {user.email}</p>
                <Button className="w-full" type="submit">
                  Join {preview.functionName}
                </Button>
              </form>
            ) : (
              <SignInPanel redirectTo={`/join/${token}`} />
            )}
          </>
        )}
      </Card>
    </main>
  );
}

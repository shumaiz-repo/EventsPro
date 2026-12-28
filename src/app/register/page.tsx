import type { Metadata } from "next";
import Link from "next/link";
import { CheckCircle2, Clock } from "lucide-react";
import { LegalLinks } from "@/components/Legal";
import { Logo } from "@/components/Logo";
import { RegisterForm } from "@/components/RegisterForm";
import { SignInPanel } from "@/components/SignInPanel";
import { Card, LinkButton } from "@/components/ui";
import { FUNCTION_TYPES } from "@/lib/presets";
import { getCustomer } from "@/lib/services/customers";
import { emailCodeReady } from "@/lib/services/email-code";
import { loadPlans } from "@/lib/services/plans";
import { getCurrentUser } from "@/lib/session";
import { signOutAction } from "../actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Register", robots: { index: false } };

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ edit?: string }> }) {
  const user = await getCurrentUser();
  const customer = user && !user.isSuperAdmin ? await getCustomer(user.id) : null;
  const editing = customer?.status === "DECLINED" || (customer?.status === "PENDING" && !!(await searchParams).edit);

  let content: React.ReactNode;
  if (!user) {
    content = (
      <>
        <h1 className="text-3xl font-bold tracking-tight">Run your own event</h1>
        <p className="mb-6 mt-2 text-stone-600">First sign in{emailCodeReady() ? " with Google or your email" : " with Google"}. Then tell us a little about your event, and we will approve your account. It is free during the launch.</p>
        <SignInPanel redirectTo="/register" />
        <p className="mt-6 text-sm text-stone-500">Only helping with someone else&apos;s event? You do not need to register. Open the invite link the organiser sent you.</p>
      </>
    );
  } else if (!user.email) {
    content = (
      <Card className="space-y-3 p-6 text-center">
        <h1 className="text-xl font-bold">You are signed in as a helper</h1>
        <p className="text-stone-600">WhatsApp sign-in is only for helping with the event you were invited to. To run your own event, sign out below, then continue with Google or your email.</p>
        <LinkButton href="/">Back to the event</LinkButton>
      </Card>
    );
  } else if (user.isSuperAdmin || customer?.status === "ACTIVE") {
    content = (
      <Card className="space-y-3 p-6 text-center">
        <CheckCircle2 className="mx-auto size-10 text-brand-600" />
        <h1 className="text-xl font-bold">{user.isSuperAdmin ? "You run this site, so you do not need to register." : "Your account is approved"}</h1>
        <LinkButton href={user.isSuperAdmin ? "/site" : "/"}>{user.isSuperAdmin ? "Open Site and plans" : "Go to my events"}</LinkButton>
      </Card>
    );
  } else if (customer && !editing) {
    const waiting = customer.status === "PENDING";
    content = (
      <Card className="space-y-3 p-6 text-center">
        <Clock className="mx-auto size-10 text-gold-500" />
        <h1 className="text-xl font-bold">{waiting ? "Waiting for approval" : "Your account is paused"}</h1>
        <p className="text-stone-600">
          {waiting ? <>Thank you, {customer.name}. We have your registration and will message you on {customer.phone}. After that, sign in here and create your event.</> : "You cannot create new events for now. Your existing events keep working."}
        </p>
        {!waiting && customer.decisionNote && <p className="whitespace-pre-line rounded-xl bg-stone-100 p-3 text-left text-sm">{customer.decisionNote}</p>}
        {waiting && <Link href="/register?edit=1" className="inline-flex min-h-11 items-center text-sm font-semibold text-brand-700 underline">Change my details</Link>}
      </Card>
    );
  } else {
    const plans = await loadPlans();
    content = (
      <>
        <h1 className="text-3xl font-bold tracking-tight">{customer ? "Your registration" : "Tell us about you"}</h1>
        <p className="mb-6 mt-2 text-stone-600">We read every registration and approve it ourselves.</p>
        {customer?.status === "DECLINED" && (
          <div className="mb-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
            <p className="font-semibold">We could not approve this for now. You can change it and send it again.</p>
            {customer.decisionNote && <p className="mt-1 whitespace-pre-line">{customer.decisionNote}</p>}
          </div>
        )}
        <RegisterForm
          again={!!customer}
          types={FUNCTION_TYPES.map((t) => ({ key: t.key, label: t.label }))}
          plans={plans.map((p) => ({ key: p.key, name: p.name })).reverse()}
          initial={{
            name: customer?.name ?? user.name ?? "", phone: customer?.phone ?? "", city: customer?.city ?? "", eventType: customer?.eventType ?? "WEDDING",
            expectedGuests: customer?.expectedGuests?.toString() ?? "", message: customer?.message ?? "", requestedPlan: customer?.requestedPlan ?? "PRO",
          }}
        />
      </>
    );
  }

  return (
    <main className="mx-auto max-w-lg px-5 py-8">
      <Link href="/" className="mb-8 inline-block"><Logo /></Link>
      {content}
      {user && (
        <form action={signOutAction} className="mt-6 text-center text-sm text-stone-500">
          Signed in as {user.email ?? user.name}. <button type="submit" className="min-h-11 font-medium underline">Sign out</button>
        </form>
      )}
      <LegalLinks className="mt-4" />
    </main>
  );
}

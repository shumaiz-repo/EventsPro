import type { Metadata } from "next";
import { getSelfAddForm } from "@/lib/services/requests";
import { Logo } from "@/components/Logo";
import { LegalLinks } from "@/components/Legal";
import { SelfAddForm } from "@/components/SelfAddForm";
import { Card } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Add your family", robots: { index: false, follow: false } };

export default async function AddMePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const form = await getSelfAddForm(token);
  if (!form) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-5 py-10">
        <Logo className="mb-6 self-center" />
        <Card className="space-y-2 p-6">
          <h1 className="text-xl font-bold">This link is not open.</h1>
          <p className="text-stone-600">Ask the family to send you a new one.</p>
        </Card>
      </main>
    );
  }
  const date = new Date(`${form.eventDate}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  return (
    <main className="mx-auto max-w-md px-5 py-8">
      <Logo className="mb-6" />
      <h1 className="text-balance text-2xl font-bold tracking-tight">{form.functionName}</h1>
      <p className="mb-5 mt-1 text-stone-600">{date}, {form.venueCity}. Please add your family&apos;s details for {form.hostName}.</p>
      <SelfAddForm token={token} kidsAgeLimit={form.kidsAgeLimit} defaultCountryCode={form.defaultCountryCode} locations={form.locations} />
      <LegalLinks className="mt-6" />
    </main>
  );
}

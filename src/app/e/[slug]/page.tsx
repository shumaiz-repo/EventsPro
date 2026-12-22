import type { Metadata } from "next";
import { siteUrl } from "@/lib/address";
import { prisma } from "@/lib/db";
import { Logo } from "@/components/Logo";
import { Card } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Event", robots: { index: false, follow: false } };

/** The front page of an event's own address. Anyone can guess the name, so it never shows the date, place or guests. */
export default async function EventHome({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const fn = await prisma.eventFunction.findUnique({ where: { slug: slug.toLowerCase() }, select: { name: true, hostName: true } });
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-5 py-10">
      <Logo className="mb-6 self-center" />
      <Card className="space-y-3 p-6">
        <h1 className="text-balance text-2xl font-bold tracking-tight">{fn ? fn.name : "There is no event at this address."}</h1>
        <p className="text-stone-600">{fn ? `To see your invitation, open the personal link that ${fn.hostName} sent you.` : "Please check the spelling, or ask the host for the link."}</p>
        <a href={siteUrl()} className="inline-flex min-h-11 items-center text-sm font-semibold text-brand-700">Organisers: sign in</a>
      </Card>
    </main>
  );
}

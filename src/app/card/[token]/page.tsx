import type { Metadata } from "next";
import { FileText } from "lucide-react";
import { siteUrl } from "@/lib/address";
import { publicCard } from "@/lib/services/cards";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ token: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const card = await publicCard((await params).token);
  if (!card) return { title: "Invitation card", robots: { index: false } };
  return {
    title: card.event,
    description: "Invitation card",
    robots: { index: false },
    // The small preview that WhatsApp shows under the link.
    openGraph: { title: card.event, description: "Invitation card", ...(card.kind === "IMAGE" ? { images: [`${siteUrl()}${card.file}`] } : {}) },
  };
}

/** Opened by guests from the link in their message. The same page for everyone. */
export default async function CardPage({ params }: Props) {
  const card = await publicCard((await params).token);
  return (
    <main className="mx-auto flex min-h-dvh max-w-2xl flex-col items-center justify-center gap-5 p-4 text-center">
      {!card ? (
        <p className="text-stone-700">This card is no longer available. Please ask the host.</p>
      ) : (
        <>
          <h1 className="text-balance text-2xl font-bold">{card.event}</h1>
          {card.kind === "IMAGE" ? (
            <img src={card.file!} alt={`Invitation card for ${card.event}`} className="w-full rounded-2xl border border-stone-200 shadow-sm" />
          ) : <FileText aria-hidden className="size-16 text-brand-700" />}
          <a href={card.file!} className="inline-flex min-h-12 items-center rounded-xl bg-brand-700 px-6 font-semibold text-white">{card.kind === "PDF" ? "Open the invitation card" : "Open full size"}</a>
        </>
      )}
    </main>
  );
}

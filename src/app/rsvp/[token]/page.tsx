import type { Metadata } from "next";
import { CalendarDays, MapPin } from "lucide-react";
import QRCode from "qrcode";
import { arrangementLabel } from "@/lib/preferences";
import { cleanPhoneInput } from "@/lib/phone";
import { getInvitation } from "@/lib/services/rsvp";
import { Logo } from "@/components/Logo";
import { LegalLinks } from "@/components/Legal";
import { GreetingForm, RsvpForm } from "@/components/RsvpForm";
import { Card } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Your invitation", robots: { index: false, follow: false }, referrer: "no-referrer" };

const nice = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

export default async function InvitationPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const inv = await getInvitation(token);
  if (!inv) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-5 py-10">
        <Logo className="mb-6 self-center" />
        <Card className="space-y-2 p-6">
          <h1 className="text-xl font-bold">This invitation link does not work.</h1>
          <p className="text-stone-600">Please ask the host to send you a new one.</p>
        </Card>
      </main>
    );
  }
  const { event, state } = inv;
  const cancelled = event.status === "CANCELLED";
  const qr = inv.passUrl ? await QRCode.toDataURL(inv.passUrl, { width: 480, margin: 2, errorCorrectionLevel: "M" }) : null;
  // wa.me needs the country code, so a number typed without one gets no button.
  const phone = cleanPhoneInput(event.hostPhone ?? "");
  const hostDigits = /^\+\d{8,15}$/.test(phone) ? phone.slice(1) : null;

  return (
    <main className="mx-auto max-w-md space-y-4 px-5 py-8">
      <header>
        <p className="text-stone-600">Dear {inv.guest.name}, {event.hostName} invites you to</p>
        <h1 className="mt-1 text-balance text-3xl font-bold tracking-tight">{event.name}</h1>
      </header>

      {event.status !== "ACTIVE" && (
        <Card role="status" className="border-amber-300 bg-amber-50 p-5 text-amber-900">
          <p className="font-semibold">{cancelled ? "This event is cancelled." : "This event is postponed. The dates below may change."}</p>
          {event.statusNote && <p className="mt-1">{event.statusNote}</p>}
        </Card>
      )}

      {qr && (
        <Card className="space-y-2 p-5 text-center">
          <h2 className="font-semibold">Your entry pass</h2>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={qr} alt="QR code of your entry pass" width={240} height={240} className="mx-auto size-60" />
          <p className="font-medium">{inv.guest.name}{inv.guest.headcount ? `, ${inv.guest.headcount} ${inv.guest.headcount === 1 ? "person" : "people"}` : ""}</p>
          <p className="text-sm text-stone-600">Show this at the entrance. Please do not share it.</p>
          <a href={qr} download="entry-pass.png" className="inline-flex min-h-11 items-center text-sm font-semibold text-brand-700">Save as a picture</a>
        </Card>
      )}

      <Card className="space-y-4 p-5">
        {inv.parts.map((p) => (
          <div key={p.id} className="space-y-1">
            {inv.parts.length > 1 && <h2 className="font-semibold">{p.name}</h2>}
            <p className="flex gap-2 text-stone-700"><CalendarDays className="mt-0.5 size-5 shrink-0 text-brand-700" />{p.date ? nice(p.date) : "The host will tell you the date"}{p.startTime && `, ${p.startTime}`}</p>
            {(p.venue || p.mapUrl) && <p className="flex gap-2 text-stone-700">
              <MapPin className="mt-0.5 size-5 shrink-0 text-brand-700" />
              <span>
                {p.venue}
                {p.mapUrl && /^https?:/.test(p.mapUrl) && <> <a href={p.mapUrl} target="_blank" rel="noreferrer" className="font-semibold text-brand-700 underline">Map</a></>}
              </span>
            </p>}
          </div>
        ))}
        {!cancelled && inv.parts.some((p) => p.date && p.answer !== "NO") && <a href={`/api/rsvp/${encodeURIComponent(token)}/calendar`} className="inline-flex min-h-11 items-center text-sm font-semibold text-brand-700">Add to my calendar</a>}
      </Card>

      {inv.arrangements.length > 0 && !cancelled && (
        <Card className="space-y-3 p-5">
          <h2 className="font-semibold">Arranged for you</h2>
          {inv.arrangements.map((a) => (
            <div key={a.type}>
              <div className="text-sm text-stone-500">{arrangementLabel(a.type)}</div>
              <p className="whitespace-pre-line">{a.text}</p>
            </div>
          ))}
        </Card>
      )}

      {state === "OPEN" && (
        <>
          <RsvpForm key={inv.guest.status} token={token} invitation={inv} />
          {event.deadline && <p className="text-center text-sm text-stone-600">Please reply by {nice(event.deadline)}.</p>}
        </>
      )}
      {(state === "CLOSED" || state === "PAST") && (
        <Card className="p-5 text-stone-700">
          {state === "PAST" ? "This event has taken place." : `Replies are closed. If your plans changed, please contact ${event.hostName}${event.hostPhone ? ` on ${event.hostPhone}` : ""}.`}
        </Card>
      )}

      {inv.canMessage && (state !== "OPEN" || inv.guest.status !== "PENDING") && (
        <GreetingForm token={token} hostName={event.hostName} hostDigits={hostDigits} guestName={inv.guest.name} />
      )}
      <p className="text-center text-xs text-stone-500">This link is only for you. The people organising this event see your answers.</p>
      <LegalLinks />
    </main>
  );
}

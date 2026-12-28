import Link from "next/link";
import { BarChart3, CalendarPlus, ChevronRight, CopyCheck, LogOut, MapPin, Plus, Users } from "lucide-react";
import { getCurrentUser } from "@/lib/session";
import { canCreateFunctions, listFunctionsForUser } from "@/lib/services/functions";
import { countWaiting, getCustomer } from "@/lib/services/customers";
import { signOutAction } from "./actions";
import { Logo, LogoMark } from "@/components/Logo";
import { LegalLinks } from "@/components/Legal";
import { SignInPanel } from "@/components/SignInPanel";
import { Badge, Card, LinkButton } from "@/components/ui";

export const dynamic = "force-dynamic";

const part = (d: string, opts: Intl.DateTimeFormatOptions) =>
  new Date(`${d}T00:00:00Z`).toLocaleDateString("en-IN", { ...opts, timeZone: "UTC" });

const FEATURES = [
  { icon: Users, title: "One shared list", text: "Everyone in the family adds guests to the same place." },
  { icon: CopyCheck, title: "No double invitations", text: "A phone number that is already on the list is caught before the guest is saved." },
  { icon: BarChart3, title: "Numbers for the caterer", text: "Gents, ladies, kids and plates for each part of the event." },
];

export default async function Home({ searchParams }: { searchParams: Promise<{ drive?: string; deleted?: string }> }) {
  const user = await getCurrentUser();

  if (!user) {
    return (
      <main className="grid min-h-dvh lg:grid-cols-2">
        <section className="hidden flex-col justify-between bg-brand-800 p-12 text-white lg:flex">
          <Logo />
          <div className="max-w-lg">
            <h2 className="text-balance text-4xl font-bold leading-tight tracking-tight">Plan the guest list together.</h2>
            <ul className="mt-10 space-y-6">
              {FEATURES.map((f) => (
                <li key={f.title} className="flex gap-4">
                  <f.icon className="mt-0.5 size-6 shrink-0 text-gold-500" />
                  <div>
                    <div className="font-semibold">{f.title}</div>
                    <p className="text-brand-100">{f.text}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
          <p className="text-sm text-brand-100">For weddings, family gatherings, reunions and more.</p>
        </section>

        <section className="flex flex-col justify-center px-5 py-10">
          <div className="mx-auto w-full max-w-sm">
            <div className="mb-8">
              <LogoMark className="mb-5 size-14 lg:hidden" />
              <h1 className="text-3xl font-bold tracking-tight">
                <span className="lg:hidden">EventsPro</span>
                <span className="hidden lg:inline">Sign in</span>
              </h1>
              <p className="mt-2 text-stone-600">Your event&apos;s guest list, shared with the people helping you plan it.</p>
            </div>
            <SignInPanel />
            <p className="mt-8 text-sm text-stone-500">Helping with someone&apos;s event? Open the invite link the organiser sent you.</p>
            <p className="mt-3 text-sm text-stone-500">Planning your own event? <Link href="/register" className="font-medium text-brand-700 underline">Register free</Link></p>
            <LegalLinks className="mt-4 justify-start" />
          </div>
        </section>
      </main>
    );
  }

  const [functions, { allowed: canCreate }, customer, waiting] = await Promise.all([
    listFunctionsForUser(user), canCreateFunctions(user), user.isSuperAdmin ? null : getCustomer(user.id), user.isSuperAdmin ? countWaiting() : 0,
  ]);

  const { drive, deleted } = await searchParams;

  return (
    <>
      <header className="border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-4 py-3">
          <Logo />
          <div className="flex min-w-0 items-center gap-2">
            <span className="hidden truncate text-sm text-stone-500 sm:inline">{user.email ?? user.name}</span>
            <form action={signOutAction}>
              <button className="inline-flex min-h-11 items-center gap-1.5 whitespace-nowrap rounded-xl px-3 text-sm font-medium text-stone-600 hover:bg-stone-100" type="submit">
                <LogOut className="size-4" /> Sign out
              </button>
            </form>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-8">
        {deleted && <p role="status" className="mb-4 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900">The event and its data were deleted.</p>}
        {drive === "expired" && (
          <p role="status" className="mb-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">The Google Drive backup took too long, so nothing was saved. Open the event&apos;s Settings, then Backup, and try again.</p>
        )}
        {customer && customer.status !== "ACTIVE" && (
          <p role="status" className="mb-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
            {customer.status === "PENDING" ? "Your registration is waiting for approval." : customer.status === "PAUSED" ? "Your account is paused, so you cannot create new events." : "Your registration was not approved for now."}{" "}
            <Link href="/register" className="font-semibold underline">See details</Link>
          </p>
        )}
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-bold tracking-tight">Your functions</h1>
          <div className="flex flex-wrap gap-2 whitespace-nowrap">
            {user.isSuperAdmin && <LinkButton href="/site" variant="secondary">Site and plans{waiting > 0 && <Badge tone="amber" className="whitespace-nowrap">{waiting} new</Badge>}</LinkButton>}
            {canCreate && functions.length > 0 && (
              <LinkButton href="/functions/new">
                <Plus className="size-4" /> Create function
              </LinkButton>
            )}
          </div>
        </div>

        {functions.length === 0 ? (
          <Card className="flex flex-col items-center px-6 py-14 text-center">
            <CalendarPlus className="size-10 text-brand-600" />
            <h2 className="mt-4 text-lg font-semibold">No functions yet</h2>
            <p className="mt-1 max-w-sm text-stone-600">
              {canCreate
                ? customer ? "Your account is approved. Create your event, then share an invite link with the people helping you." : "Create one, then share an invite link with the people helping you."
                : user.email ? "Ask the organiser for an invite link to join theirs, or register to run your own." : "Ask the organiser to invite you again."}
            </p>
            {canCreate && (
              <LinkButton href="/functions/new" className="mt-6">
                <Plus className="size-4" /> Create function
              </LinkButton>
            )}
          </Card>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2">
            {functions.map((f) => (
              <li key={f.id}>
                <Link href={`/f/${f.id}`} className="group block h-full rounded-2xl">
                  <Card className="flex h-full items-center gap-4 transition-colors group-hover:border-brand-600">
                    <div className="w-16 shrink-0 rounded-xl bg-brand-50 py-2 text-center text-brand-800">
                      <div className="text-xs font-semibold">{part(f.eventDate, { month: "short" })}</div>
                      <div className="text-2xl font-bold leading-tight tabular-nums">{part(f.eventDate, { day: "numeric" })}</div>
                      <div className="text-xs">{part(f.eventDate, { year: "numeric" })}</div>
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-semibold">{f.name}</div>
                      <div className="mt-0.5 flex items-center gap-1 text-sm text-stone-500">
                        <MapPin className="size-4 shrink-0" /> <span className="truncate">{f.venueCity}</span>
                      </div>
                      <div className="mt-2 flex flex-wrap gap-1">
                        <Badge>{f.typeLabel}</Badge>
                        {f.status === "PENDING" && <Badge tone="amber">Waiting for approval</Badge>}
                      </div>
                    </div>
                    <ChevronRight className="size-5 shrink-0 text-stone-400 transition-transform group-hover:translate-x-0.5" />
                  </Card>
                </Link>
              </li>
            ))}
          </ul>
        )}
        {!canCreate && !customer && user.email && <p className="mt-8 text-center text-sm text-stone-600">Planning your own event? <Link href="/register" className="font-medium text-brand-700 underline">Register free</Link></p>}
        <LegalLinks className="mt-10" />
      </main>
    </>
  );
}

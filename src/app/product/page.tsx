import type { Metadata } from "next";
import { Check, CopyCheck, Download, HeartHandshake, MessageCircle, QrCode, Users, Utensils } from "lucide-react";
import { LegalLinks } from "@/components/Legal";
import { Logo, LogoMark } from "@/components/Logo";
import { LinkButton } from "@/components/ui";
import { siteUrl } from "@/lib/address";
import { loadPlans } from "@/lib/services/plans";
import { FEATURES } from "@/lib/plans";

export const dynamic = "force-dynamic"; // shows the plans the site owner has set
export const metadata: Metadata = {
  title: { absolute: "EventsPro: plan your guest list together" },
  description: "One shared guest list for weddings and family events. Invite, collect replies, count plates and check guests in.",
  robots: { index: false }, // friends and family only for now. Remove this line when EventsPro opens to everyone.
};

const PARTS = [
  { icon: Users, title: "One list for both families", text: "Share a link with the people helping you. Everyone adds guests from their own phone, and you choose what each helper can see." },
  { icon: CopyCheck, title: "Nobody invited twice", text: "If a phone number, or a name in the same group, is already on the list, you are told before you save." },
  { icon: MessageCircle, title: "Replies without phone calls", text: "Each guest gets a private link to say yes or no and how many are coming. Send it from your own WhatsApp." },
  { icon: Utensils, title: "A number for the caterer", text: "Gents, ladies, kids and plates for each part of the event, with the extra percentage you choose." },
  { icon: HeartHandshake, title: "Care for special guests", text: "Hotel, pickup, food and access needs become tasks that your team can share." },
  { icon: QrCode, title: "Calm at the entrance", text: "Guests show a QR pass, and your team checks them in with a phone." },
];

const STEPS = [
  ["Register", "Sign in with Google and tell us about your event."],
  ["Get approved", "We read every registration and message you on WhatsApp."],
  ["Create your event", "Choose the type. Its functions and guest groups are ready to use."],
  ["Bring your helpers", "Send them a link and start adding guests."],
];

const CHAT = [
  { me: true, text: "Add Rasheed and family, 5 people, and Najeeb from Dubai. Both for the Nikah." },
  { me: false, text: "I added both to your draft. What are their phone numbers, and how many are coming with Najeeb?" },
  { me: true, text: "Najeeb is alone. I will send the numbers later." },
];

const SAMPLE = [["Aysha and family", "Father's side", "5"], ["Rahul Menon", "College friends", "2"], ["Fathima and Yusuf", "Neighbours", "4"]];

export default async function ProductPage() {
  const plans = await loadPlans();
  const app = siteUrl(); // this page can be on its own address, so links to the app are complete
  const register = `${app}/register`;
  return (
    <div className="bg-white">
      <header className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-5 py-4">
        <Logo />
        <a href={app} className="inline-flex min-h-11 items-center rounded-xl px-3 text-sm font-semibold text-brand-700 hover:bg-brand-50">Sign in</a>
      </header>

      <main>
        <section className="bg-brand-800 text-white">
          <div className="mx-auto grid max-w-6xl items-center gap-12 px-5 py-14 md:grid-cols-2 md:py-24">
            <div>
              <h1 className="text-balance text-4xl font-bold leading-tight tracking-tight sm:text-5xl">The whole family&apos;s guest list, in one place</h1>
              <p className="mt-5 max-w-md text-lg text-brand-100">For weddings, engagements and family gatherings. Add guests together, collect replies and know how many plates to order.</p>
              <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-3">
                <LinkButton href={register} prefetch={false} variant="secondary" className="border-transparent px-6 text-base text-brand-800">Register free</LinkButton>
                <span className="text-sm text-brand-100">Free during the launch. No card needed.</span>
              </div>
            </div>
            <div aria-hidden className="mx-auto w-full max-w-sm rounded-3xl bg-white p-5 text-stone-900 shadow-2xl">
              <div className="flex items-center gap-3">
                <LogoMark className="size-9" />
                <div><div className="font-semibold">Sara and Omar&apos;s wedding</div><div className="text-sm text-stone-500">Sunday, 17 January</div></div>
              </div>
              <div className="mt-5 grid grid-cols-3 gap-2 text-center">
                {[["412", "invited"], ["286", "coming"], ["301", "plates"]].map(([n, l]) => (
                  <div key={l} className="rounded-xl bg-brand-50 py-3"><div className="text-2xl font-bold tabular-nums text-brand-800">{n}</div><div className="text-xs text-stone-600">{l}</div></div>
                ))}
              </div>
              <ul className="mt-4 divide-y divide-stone-200">
                {SAMPLE.map(([name, group, n]) => (
                  <li key={name} className="flex items-center justify-between py-3">
                    <div><div className="font-medium">{name}</div><div className="text-sm text-stone-500">{group}</div></div>
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-1 text-sm font-medium text-emerald-800"><Check className="size-4" /> {n}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-5 py-16 md:py-20">
          <h2 className="max-w-xl text-balance text-3xl font-bold tracking-tight">From the first name on the list to the last guest at the door</h2>
          <div className="mt-10 grid gap-x-10 gap-y-9 sm:grid-cols-2 lg:grid-cols-3">
            {PARTS.map((p) => (
              <div key={p.title}>
                <p.icon className="size-7 text-gold-500" aria-hidden />
                <h3 className="mt-3 text-lg font-semibold">{p.title}</h3>
                <p className="mt-1 text-stone-600">{p.text}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="bg-stone-100">
          <div className="mx-auto grid max-w-6xl items-center gap-10 px-5 py-16 md:grid-cols-2">
            <div>
              <h2 className="text-balance text-3xl font-bold tracking-tight">Tell the AI assistant who to invite</h2>
              <p className="mt-4 text-stone-600">Building the list is the longest job in any event. Type a message, paste a list or send a screenshot, and the assistant fills in the names, families and functions for you.</p>
              <ul className="mt-5 space-y-3 text-stone-700">
                {[
                  "It asks when a phone number or a headcount is missing.",
                  "It answers in your own language, including Malayalam.",
                  "Nothing joins your guest list until you check it and press Add.",
                ].map((t) => <li key={t} className="flex gap-2"><Check className="mt-1 size-4 shrink-0 text-brand-600" aria-hidden /> {t}</li>)}
              </ul>
              <p className="mt-5 text-sm text-stone-600">The assistant is optional. It works with your own Claude, Gemini or ChatGPT key, and what you send it goes to the company you choose.</p>
            </div>
            <div className="mx-auto w-full max-w-md space-y-3 rounded-3xl bg-white p-5 shadow-sm" role="img" aria-label="An example chat. The person asks to add two families, and the assistant asks for the missing phone numbers and headcount.">
              {CHAT.map((c) => (
                <p key={c.text} className={c.me ? "ml-10 rounded-2xl rounded-br-sm bg-brand-700 px-4 py-3 text-white" : "mr-10 rounded-2xl rounded-bl-sm bg-stone-100 px-4 py-3 text-stone-800"}>{c.text}</p>
              ))}
              <div className="flex items-center justify-between border-t border-stone-200 pt-4">
                <span className="text-sm text-stone-600">2 in your draft</span>
                <span className="rounded-xl bg-brand-50 px-4 py-2 text-sm font-semibold text-brand-800">Check and add</span>
              </div>
            </div>
          </div>
        </section>

        <section className="bg-brand-50">
          <div className="mx-auto max-w-6xl px-5 py-16">
            <h2 className="text-3xl font-bold tracking-tight">How to start</h2>
            <ol className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
              {STEPS.map(([title, text], i) => (
                <li key={title} className="border-t-2 border-brand-700 pt-4">
                  <span className="text-sm font-semibold text-brand-700">Step {i + 1}</span>
                  <h3 className="mt-1 text-lg font-semibold">{title}</h3>
                  <p className="mt-1 text-stone-600">{text}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-5 py-16">
          <h2 className="text-3xl font-bold tracking-tight">Plans</h2>
          <p className="mt-2 text-stone-600">Everything is free during the launch. If that changes, we will ask you first.</p>
          <div className="mt-8 grid gap-5 md:grid-cols-3">
            {[...plans].reverse().map((p) => {
              const best = p.key === "PRO";
              return (
                <div key={p.key} className={best ? "rounded-2xl border-2 border-brand-700 p-6" : "rounded-2xl border border-stone-200 p-6"}>
                  <h3 className="text-xl font-bold">{p.name}</h3>
                  <p className="mt-1 text-sm font-medium text-brand-700">Free during the launch</p>
                  <ul className="mt-5 space-y-2 text-sm text-stone-700">
                    {[
                      p.maxGuests === null ? "No limit on guest entries" : `Up to ${p.maxGuests} guest entries`,
                      `${p.maxApprovedMembers} team members`, `${p.maxSubFunctions} functions in each event`, "Excel and Google Drive backup",
                      ...p.features.map((f) => (f === "ASSISTANT" ? "AI assistant, with your own AI key" : FEATURES[f].label)),
                    ].map((t) => <li key={t} className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-brand-600" aria-hidden /> {t}</li>)}
                  </ul>
                </div>
              );
            })}
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-5 pb-16">
          <div className="grid gap-8 rounded-3xl bg-stone-100 p-7 md:grid-cols-[1fr_auto] md:items-center md:p-10">
            <div>
              <h2 className="flex items-center gap-2 text-2xl font-bold tracking-tight"><Download className="size-6 text-gold-500" aria-hidden /> Your guest list stays yours</h2>
              <p className="mt-2 max-w-2xl text-stone-600">Only your event&apos;s team and the people who run EventsPro can open it. We do not sell it or show adverts. Download everything as Excel or save it in your own Google Drive, and delete the event when you no longer need it.</p>
            </div>
            <LinkButton href={register} prefetch={false} className="px-6 text-base">Register free</LinkButton>
          </div>
        </section>
      </main>
      <footer className="border-t border-stone-200 px-5 py-4"><LegalLinks /></footer>
    </div>
  );
}

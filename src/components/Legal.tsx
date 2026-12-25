import Link from "next/link";
import type { ReactNode } from "react";
import { Logo } from "./Logo";
import { cn } from "./ui";

/** The footer: links to the two public pages, and who runs the site. They open in a new tab, so nobody loses a half-filled form. */
export function LegalLinks({ className }: { className?: string }) {
  const link = "inline-flex min-h-11 items-center underline hover:text-stone-800";
  return (
    <div className={cn("flex flex-wrap items-center justify-center gap-x-5 text-sm text-stone-500", className)}>
      <nav aria-label="Privacy and terms" className="contents">
        <Link href="/privacy" target="_blank" prefetch={false} className={link}>Privacy Policy</Link>
        <Link href="/terms" target="_blank" prefetch={false} className={link}>Terms of Service</Link>
      </nav>
      <span className="py-2">Powered by Citfo Infotech</span>
    </div>
  );
}

export function LegalPage({ title, updated, children }: { title: string; updated: string; children: ReactNode }) {
  return (
    <main className="mx-auto max-w-2xl px-5 py-8">
      <Link href="/" className="inline-block"><Logo /></Link>
      <h1 className="mt-8 text-3xl font-bold tracking-tight">{title}</h1>
      <p className="mt-1 text-sm text-stone-500">Last updated: {updated}</p>
      <div className="mt-6 space-y-8 text-stone-700">{children}</div>
      <LegalLinks className="mt-10 border-t border-stone-200 pt-4" />
    </main>
  );
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="text-xl font-semibold text-stone-900">{title}</h2>
      {children}
    </section>
  );
}

export const List = ({ children }: { children: ReactNode }) => <ul className="list-disc space-y-2 pl-5">{children}</ul>;

/** CONTACT_EMAIL is optional. Without it, people are sent to the address Google shows when they sign in. */
export function Contact() {
  const email = process.env.CONTACT_EMAIL?.trim();
  if (email) return <a href={`mailto:${email}`} className="font-medium text-brand-700 underline">{email}</a>;
  return <>the support address that Google shows for EventsPro when you choose Continue with Google</>;
}

import type { Metadata } from "next";
import Link from "next/link";
import { Contact, LegalPage, List, Section } from "@/components/Legal";

export const dynamic = "force-dynamic"; // reads CONTACT_EMAIL while running
export const metadata: Metadata = { title: "Terms of Service" };

export default function TermsPage() {
  return (
    <LegalPage title="Terms of Service" updated="25 December 2026">
      <p>These terms apply when you use EventsPro. By using it, you agree to them. If you do not agree, please do not use it.</p>

      <Section title="The service">
        <p>EventsPro helps you plan an event&apos;s guest list, invite guests, collect replies and check people in. It is still being tested and improved, so features may change, and the site may sometimes be slow or unavailable.</p>
      </Section>

      <Section title="Your account">
        <p>You sign in with your Google account or a code sent to your email, and must be an adult. Keep that account and your email safe, because you are responsible for what is done with it here.</p>
        <p>To run your own events, you register and we approve your account. Please give correct details. We may decline a registration, or pause an account so that it cannot create new events.</p>
      </Section>

      <Section title="Guests' information">
        <p>If you add other people&apos;s details, you agree to:</p>
        <List>
          <li>add only people you have a good reason to invite, and use their details only for your event;</li>
          <li>give access only to helpers you trust;</li>
          <li>respect a guest who asks you to correct or remove their details, or to stop messaging them.</li>
        </List>
        <p>The <Link href="/privacy" className="font-medium text-brand-700 underline">Privacy Policy</Link> explains how we handle this information.</p>
      </Section>

      <Section title="What is not allowed">
        <List>
          <li>Sending spam, or messages that are unlawful, abusive or misleading.</li>
          <li>Trying to open events or data you have no permission to see.</li>
          <li>Disturbing, overloading or attacking the service.</li>
          <li>Breaking the rules of services you use with EventsPro, such as WhatsApp and Google.</li>
        </List>
      </Section>

      <Section title="Your content">
        <p>What you enter stays yours. You allow us to store and process it only to provide the service.</p>
      </Section>

      <Section title="Keep your own backup">
        <p>Organisers can download their event as an Excel file or save it in their Google Drive. Please do this regularly. We cannot promise to recover lost data.</p>
      </Section>

      <Section title="The assistant">
        <p>The optional AI assistant can make mistakes. Check what it suggests before you save it.</p>
        <p>If you add your own AI key, the AI company charges you directly under its own terms, for everything your team sends to the assistant.</p>
      </Section>

      <Section title="Plans">
        <p>Each plan has limits, which you can see in the event&apos;s Settings. All plans are free during the launch. If we start to charge, we will tell you first, and you will see the price before you agree to it.</p>
      </Section>

      <Section title="Our responsibility">
        <p>EventsPro is provided as it is, without guarantees. As far as the law allows, we are not responsible for losses that come from using it, such as wrong counts, messages that did not arrive, lost data or time when the site was not available. Nothing here takes away rights that the law gives you.</p>
      </Section>

      <Section title="Ending use">
        <p>You can stop using EventsPro at any time. Organisers can delete an event in its Settings, and anyone can ask us to delete their account. We may block an account or event that breaks these terms, or close the service. If we close it, we will try to give organisers time to save their data.</p>
      </Section>

      <Section title="Changes and contact">
        <p>If these terms change, we will update this page and its date. For questions, write to <Contact />.</p>
      </Section>
    </LegalPage>
  );
}

import type { Metadata } from "next";
import { Contact, LegalPage, List, Section } from "@/components/Legal";

export const dynamic = "force-dynamic"; // reads CONTACT_EMAIL while running
export const metadata: Metadata = { title: "Privacy Policy" };

const A = ({ href, children }: { href: string; children: string }) => (
  <a href={href} target="_blank" rel="noreferrer" className="font-medium text-brand-700 underline">{children}</a>
);

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy Policy" updated="29 December 2026">
      <p>EventsPro helps families and hosts plan the guest list of an event. This page explains what information it holds, why, and who can see it.</p>

      <Section title="What we collect">
        <List>
          <li><strong>When you sign in with Google:</strong> your name, email address, profile picture and the sign-in details Google gives us. We never see your Google password.</li>
          <li><strong>When you sign in with an email code:</strong> your email address, and when you asked for a code.</li>
          <li><strong>When you are invited as a helper by mobile number:</strong> your name and number, which the organiser or a function manager enters. You show that the number is yours by sending us a WhatsApp message with a short code. We keep when it arrived, not the message.</li>
          <li><strong>When you register to run events:</strong> your name, WhatsApp number, city, the kind of event you plan, and our notes about your account. We use these to approve your account and contact you about it.</li>
          <li><strong>About an event:</strong> its name, date, venue, host and other details the organiser enters, and invitation cards they upload. Anyone who has a card&apos;s link can open that card.</li>
          <li><strong>AI keys:</strong> if an organiser adds their own key for the assistant, we store it encrypted, use it only for that event and never show it again. We also keep the cost of each request, not its text.</li>
          <li><strong>About guests:</strong> name, phone and WhatsApp numbers, place, group, number of people, and notes. The organiser and their helpers enter these, or a guest sends them through a form.</li>
          <li><strong>When a guest replies:</strong> whether they are coming, how many people, messages, and answers to the host&apos;s questions. These can be about food, health needs, travel or a hotel. Guests choose whether to answer them.</li>
          <li><strong>At the event:</strong> who was checked in, and when.</li>
          <li><strong>Technical records:</strong> our hosting provider may record details such as your IP address and the pages requested, to run and protect the site.</li>
        </List>
        <p>If you add people from your phone&apos;s contacts or a file, only the people you choose are saved.</p>
      </Section>

      <Section title="How we use it">
        <p>We use it to run EventsPro: to show the guest list to the event&apos;s team, prevent double invitations, collect replies, count people for food, make arrangements, and check guests in. We do not sell it, and we do not use it for advertising.</p>
      </Section>

      <Section title="Who can see it">
        <List>
          <li><strong>The event&apos;s team:</strong> the organiser, and the helpers they approve. The organiser decides how much each helper can see. The team can see each other&apos;s names, and organisers can see members&apos; email addresses. Organisers and function managers can see the numbers of helpers invited by mobile number.</li>
          <li><strong>The people who run this site:</strong> they can open events to give support and keep the service working.</li>
          <li><strong>Our hosting provider:</strong> Amazon Web Services stores the data for us, and sends and checks the email codes.</li>
          <li><strong>WhatsApp (Meta):</strong> only when a host sends a message through WhatsApp, a guest replies there, or a helper signs in with WhatsApp.</li>
          <li><strong>AI services:</strong> only if the assistant is turned on for the event. What is typed to the assistant, which can include guests&apos; names and numbers, then goes with the event&apos;s lists of functions, groups and places to the service chosen for that event:Anthropic (Claude), Google (Gemini) or OpenAI (ChatGPT). That company&apos;s own terms apply.</li>
          <li><strong>Authorities:</strong> if the law requires it.</li>
        </List>
        <p>These companies may process data in other countries.</p>
      </Section>

      <Section title="Google Drive backups">
        <p>An organiser can save a backup of their event in their own Google Drive. EventsPro asks for permission first. It can only reach files it created itself, not your other files. We use the access once to save the backup and do not keep it. We keep only the time of the last backup, who made it and its link.</p>
        <p>EventsPro&apos;s use and transfer of information received from Google APIs follows the <A href="https://developers.google.com/terms/api-services-user-data-policy">Google API Services User Data Policy</A>, including the Limited Use requirements. Information from your Google account or Drive is not sent to AI services.</p>
        <p>You can remove EventsPro&apos;s access at any time in your <A href="https://myaccount.google.com/connections">Google Account</A>. Backup files stay in your Drive until you delete them.</p>
      </Section>

      <Section title="Cookies">
        <p>We use only the cookies needed to sign you in and keep the site secure. There are no advertising or tracking cookies.</p>
      </Section>

      <Section title="How long we keep it">
        <p>We keep an event&apos;s data until its organiser deletes the event in Settings, or asks us to. Deleting an event removes its guests, replies, messages and team list from our live database at once. A safety copy of the database made earlier may still hold them for some time. A guest removed from a list disappears from the app at once, but a hidden copy stays in the database until the event is deleted. Copies that people downloaded or saved in their own Drive are under their control.</p>
      </Section>

      <Section title="Your choices">
        <p>You can ask to see, correct or delete information about you. If you are a guest, it is quickest to ask the host who invited you. You can also write to us, and we may need to check with the host or confirm who you are first.</p>
      </Section>

      <Section title="Security">
        <p>The site uses an encrypted connection, and each event is visible only to its own team. Invitation links are private, so please do not share yours. No system is perfectly secure, but we work to protect your information.</p>
      </Section>

      <Section title="Children">
        <p>EventsPro accounts are for adults. A guest list may include the number of children in a family.</p>
      </Section>

      <Section title="Changes and contact">
        <p>If this policy changes, we will update this page and its date. For questions or requests, write to <Contact />.</p>
      </Section>
    </LegalPage>
  );
}

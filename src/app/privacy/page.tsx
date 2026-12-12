import type { Metadata } from "next";
import { Contact, LegalPage, List, Section } from "@/components/LegalPage";
import { EMAIL_SENDING, LEGAL, operatorName } from "@/lib/legal";

export const metadata: Metadata = { title: "Privacy Policy · Trading Guild" };

export default function PrivacyPage() {
  return (
    <LegalPage
      title="Privacy Policy"
      intro={
        <div className="space-y-3">
          <p>This policy explains what {operatorName()} (&ldquo;we&rdquo;) collects when you use {LEGAL.site}, why, and what you can do about it.</p>
          <div className="border-l-2 border-ice/60 bg-glass px-4 py-3 text-sm text-fg/90">
            In short: we keep what you put in so the site can work for you. Only you can see your journal. We don&apos;t sell your information, show ads, or use tracking or analytics cookies. You can delete your account, and your data with it, at any time.
          </div>
        </div>
      }
    >
      <Section n={1} title="What we collect">
        <List items={[
          <><b className="text-fg">Account details:</b> your email address and your password, which our sign-in provider stores only in hashed form. When you sign up we also record the date and version of the terms you agreed to, and that you confirmed you are 18 or older.</>,
          <><b className="text-fg">What you put in:</b> trades and exits, notes, tags such as emotions and mistakes, checklists, your playbook, daily reviews, backtest sessions, account rules, screenshots, example images, and market-data files you upload.</>,
          <><b className="text-fg">Technical data:</b> cookies that keep you signed in, and the logs our hosting and database providers keep for security and operation, such as IP address, browser type and the time of each request.</>,
        ]} />
      </Section>

      <Section n={2} title="How we use it">
        <List items={[
          "to store your journal and show it to you, and to work out your stats;",
          ...(EMAIL_SENDING ? ["to send account emails, such as confirming your address, resetting a password, or telling you about an important change to these policies;"] : []),
          "to keep the site secure, and to find and fix problems.",
        ]} />
        <p>We don&apos;t sell or rent your information, use it for advertising, or share it with data brokers.</p>
      </Section>

      <Section n={3} title="Who can see it">
        <p>You. The database itself checks every request, so other members can&apos;t read your data. As the people who run the site, we can technically reach the database. We only look at your data when it&apos;s needed to run or secure the site, to fix a problem you&apos;ve asked us about, or when the law requires it.</p>
      </Section>

      <Section n={4} title="Companies that help run the site">
        <p>These providers process data for us, under their own security and privacy commitments:</p>
        <List items={[
          <><b className="text-fg">Supabase</b>: database, sign-in and file storage.</>,
          <><b className="text-fg">Vercel</b>: hosting the website.</>,
          ...(EMAIL_SENDING ? [<><b className="text-fg">An email delivery provider</b>: sending account emails.</>] : []),
        ]} />
        <p>Some pages show other people&apos;s content. Video thumbnails on the Resources page load from YouTube&apos;s servers, so Google can see your IP address when you view that page. Our server fetches the economic calendar and news headlines itself, so those providers don&apos;t see you unless you follow a link to them.</p>
      </Section>

      <Section n={5} title="Cookies">
        <p>We only use cookies that keep you signed in. There are no advertising or analytics cookies.</p>
      </Section>

      <Section n={6} title="How long we keep it">
        <p>We keep your data while you have an account. When you delete your account from the Account page, your journal, files and sign-in are removed from our live database straight away. Copies can remain in our providers&apos; backups and logs for a limited time until they are overwritten.</p>
      </Section>

      <Section n={7} title="Your choices">
        <List items={[
          "See and correct your data at any time in the app.",
          "Export your trades as a CSV file, or download a full copy of everything you've saved, from the Account page.",
          "Delete your account and data from the Account page.",
          <>For anything else, email <Contact />. We will answer within 30 days.</>,
        ]} />
        <p>Depending on where you live, you may have further rights over your data. Contact us and we will honour them where they apply.</p>
      </Section>

      <Section n={8} title="Security">
        <p>Traffic to the site is encrypted, passwords are stored hashed, and the database only returns your own rows to you. No system is perfectly secure, so please use a strong password that you don&apos;t use anywhere else.</p>
      </Section>

      <Section n={9} title="Age">
        <p>The site is for people 18 and older. We don&apos;t knowingly collect information from anyone younger, and we will delete an account we learn belongs to someone under 18.</p>
      </Section>

      <Section n={10} title="Where data is stored">
        <p>Our providers may store and process data in the United States and in other countries where they operate.</p>
      </Section>

      <Section n={11} title="Changes">
        <p>We will post any update here with a new date. If a change matters, we will tell you on the site or by email before it takes effect.</p>
      </Section>

      <Section n={12} title="Contact">
        <p>Privacy questions and requests: <Contact />.</p>
      </Section>
    </LegalPage>
  );
}

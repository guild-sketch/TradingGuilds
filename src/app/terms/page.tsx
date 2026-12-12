import type { Metadata } from "next";
import Link from "next/link";
import { Contact, LegalPage, List, Section } from "@/components/LegalPage";
import { EMAIL_SENDING, LEGAL, operatorName } from "@/lib/legal";
import { STORAGE_QUOTA_MB } from "@/lib/storage-limits";

export const metadata: Metadata = { title: "Terms of Use · Trading Guild" };

export default function TermsPage() {
  return (
    <LegalPage
      title="Terms of Use"
      intro={<p>These terms are the agreement between you and {operatorName()} (&ldquo;we&rdquo;, &ldquo;us&rdquo;) for using {LEGAL.site}. Please read them with the <Link href="/privacy" className="text-ice-light hover:text-fg">Privacy Policy</Link> and the <Link href="/disclaimer" className="text-ice-light hover:text-fg">Risk Disclosure</Link>, which are part of them.</p>}
    >
      <Section n={1} title="Agreeing to these terms">
        <p>By creating an account or using the site, you agree to these terms. If you don&apos;t agree, don&apos;t use the site.</p>
      </Section>

      <Section n={2} title="Who can use it">
        <p>You must be at least 18 years old. You are responsible for making sure that using the site, and trading, is legal where you live.</p>
      </Section>

      <Section n={3} title="What the site is, and what it isn't">
        <p>{LEGAL.site} is a free set of tools for journaling trades, reviewing your days, backtesting ideas and keeping track of your own risk rules. It also lists free learning material made by others.</p>
        <List items={[
          "It is not a broker or an exchange, and it never places, routes or holds orders or money.",
          "We are not registered as an investment adviser, commodity trading advisor or broker, and nothing on the site is advice or a recommendation to buy or sell anything.",
          "Figures the site works out for you, such as profit and loss, R multiples, position sizes and where an account stands against a prop firm's rules, are estimates from what you entered. Check them against your broker's and your firm's own records, which always win.",
          "Prop-firm presets summarise rules as a firm published them on the date shown. Firms change their rules without telling us.",
          "We are not affiliated with, or endorsed by, any firm, platform, exchange or creator named on the site, including Arctic Funding, NinjaTrader, CME Group, TradingView and YouTube. Their names and marks belong to them.",
        ]} />
      </Section>

      <Section n={4} title="Your account">
        <p>Use a real email address you control and a strong password that you don&apos;t use elsewhere. One account is for one person. You are responsible for what happens under your account, so tell us straight away at <Contact /> if you think someone else has used it.</p>
        {!EMAIL_SENDING && <p>We don&apos;t check email addresses at sign-up yet, and there is no password reset by email. Keep your password somewhere safe: if you lose it, we may not be able to give you back access to that account.</p>}
      </Section>

      <Section n={5} title="Your data">
        <p>What you put into the site, such as trades, notes, screenshots, reviews and uploaded files, stays yours. You let us store and process it only to run the site for you, as the Privacy Policy describes. Other members can&apos;t see it.</p>
        <p>Only upload material you have the right to use. Market data you export from a trading platform is usually licensed to you by your data provider for your own use; it stays private to your account here, and keeping within that licence is your responsibility.</p>
        <p>Keep your own copies of anything important. You can export your trades as a CSV file at any time.</p>
      </Section>

      <Section n={6} title="Fair use">
        <p>Don&apos;t:</p>
        <List items={[
          "break the law, or use the site to help anyone else do so;",
          "try to get into other people's accounts or data, or test, probe or get around the site's security;",
          "scrape the site, overload it, or reach it with automated tools other than an ordinary browser;",
          "upload malware, or material that is illegal or that you have no right to share;",
          "use the site to sell trading advice or signals to others.",
        ]} />
        <p>Each account has {STORAGE_QUOTA_MB} MB for screenshots and market-data files, and single files have size limits. The site is free and shared, so we may change these limits.</p>
      </Section>

      <Section n={7} title="Other people's content">
        <p>Videos, channels, news headlines and the economic calendar come from third parties. We pick them as useful, not as endorsements, and the creators&apos; views are their own. Their own terms apply when you follow a link, and we can&apos;t promise their content is accurate or will stay available.</p>
      </Section>

      <Section n={8} title="Changes, suspension and closing your account">
        <p>The site is free and offered as it stands. We may change, pause or end any part of it. We may suspend or close an account that breaks these terms or puts the site or other members at risk.</p>
        <p>You can delete your account at any time from the Account page. That deletes your data as the Privacy Policy describes.</p>
      </Section>

      <Section n={9} title="No warranty">
        <p>The site is provided &ldquo;as is&rdquo; and &ldquo;as available&rdquo;, without warranties of any kind, express or implied, including fitness for a particular purpose, accuracy and uninterrupted or error-free operation, to the fullest extent the law allows.</p>
      </Section>

      <Section n={10} title="Limits on our liability">
        <p>To the fullest extent the law allows, we are not liable for any trading loss, lost profit, lost data, or any indirect, incidental, special or consequential damage arising from your use of the site, even if we were told it was possible. Our total liability for any claim about the site is limited to the greater of fifty US dollars or what you paid us in the twelve months before the claim, which for a free account is nothing. Some places don&apos;t allow some of these limits, so they may not all apply to you.</p>
      </Section>

      <Section n={11} title="Your responsibility to us">
        <p>If a claim is brought against us because of how you used the site, or because you broke these terms, you agree to cover our reasonable costs of dealing with it, to the extent the law allows.</p>
      </Section>

      <Section n={12} title="Law and disputes">
        <p>These terms are governed by the laws of the State of {LEGAL.state}, USA, without regard to its conflict-of-law rules. If something goes wrong, please contact us first; most problems can be sorted out that way. Any dispute that can&apos;t be resolved informally will be heard in the state or federal courts located in {LEGAL.state}, and you and we agree to their jurisdiction.</p>
      </Section>

      <Section n={13} title="Changes to these terms">
        <p>We may update these terms. The date at the top shows the latest version. If a change matters, we will tell you on the site or by email before it takes effect. Using the site after that means you accept the new terms.</p>
      </Section>

      <Section n={14} title="Contact">
        <p>Questions about these terms: <Contact />.</p>
      </Section>
    </LegalPage>
  );
}

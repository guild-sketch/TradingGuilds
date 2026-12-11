import type { Metadata } from "next";
import { Contact, LegalPage, List, Section } from "@/components/LegalPage";
import { LEGAL } from "@/lib/legal";

export const metadata: Metadata = { title: "Risk Disclosure · Trading Guild" };

export default function DisclaimerPage() {
  return (
    <LegalPage
      title="Risk Disclosure"
      intro={<p className="border-l-2 border-loss/60 bg-glass px-4 py-3 text-fg/90">Trading futures carries a substantial risk of loss and is not suitable for everyone. {LEGAL.site} is a journaling and research tool. Nothing on it is financial, investment or trading advice.</p>}
    >
      <Section n={1} title="Futures are risky">
        <List items={[
          "Futures are leveraged: a small move in the market can mean a large gain or loss relative to the money in your account.",
          "You can lose more than the money you put in, and losses can come quickly, including when markets gap or stop trading normally.",
          "Only trade with money you can afford to lose.",
        ]} />
      </Section>

      <Section n={2} title="Not advice">
        <p>We are not registered with the CFTC or the NFA, or with any securities regulator, and we are not a broker or adviser. Nothing on the site is a recommendation to buy or sell anything, or a statement that a strategy suits you. Decide for yourself, and talk to a licensed professional if you need advice.</p>
      </Section>

      <Section n={3} title="Backtests and replays are hypothetical">
        <p>Backtest sessions, bar replays and any results drawn from them are simulated. They are not actual trading, and they have real limits:</p>
        <List items={[
          "the trades were never executed, so fills, slippage, commissions and liquidity may differ from what a real order would have got;",
          "they are made with hindsight, and it is easy, even without meaning to, to pick setups that look better than they would have in real time;",
          "they leave out the pressure of real money, which changes how people trade.",
        ]} />
        <p>No representation is made that any account will or is likely to achieve profits or losses like those shown. Past results, real or simulated, do not guarantee future results.</p>
      </Section>

      <Section n={4} title="Calculators and prop-firm tools are estimates">
        <p>The size calculator, R multiples, statistics and prop-firm account tracker work from what you enter and from rules as a firm published them on a given date. They can be wrong or out of date. Your broker&apos;s statements and your firm&apos;s own dashboard and rules always take precedence. Check before you act.</p>
      </Section>

      <Section n={5} title="Market data and other people's content">
        <p>Prices, the economic calendar and headlines come from third parties. They may be delayed, incomplete or wrong. Educational videos and channels reflect their creators&apos; own views, not ours.</p>
      </Section>

      <Section n={6} title="Questions">
        <p><Contact /></p>
      </Section>
    </LegalPage>
  );
}

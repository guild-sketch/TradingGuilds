import Link from "next/link";

/** On every page: the not-advice line and the legal links. */
export function SiteFooter() {
  return (
    <footer className="mx-auto mt-16 w-full max-w-6xl px-6 pb-8">
      <div className="flex flex-wrap items-start justify-between gap-x-8 gap-y-3 border-t border-line pt-5 text-xs text-subtle">
        <p className="max-w-2xl">
          Trading Guild is a journaling and research tool, not financial advice. Futures trading carries a substantial risk of loss, and backtest results are hypothetical.
        </p>
        <nav className="flex gap-5">
          <Link href="/terms" className="hover:text-fg">Terms</Link>
          <Link href="/privacy" className="hover:text-fg">Privacy</Link>
          <Link href="/disclaimer" className="hover:text-fg">Risk disclosure</Link>
        </nav>
      </div>
    </footer>
  );
}

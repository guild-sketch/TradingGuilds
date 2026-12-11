import { FULL_AT, groupQuotes, tileColor, type EtfQuote } from "@/lib/etfs";
import { getEtfQuotes } from "@/lib/sources";
import { APP_TIMEZONE } from "@/lib/time";
import { viewerIsAdmin } from "@/lib/viewer";

const pct = (v: number) => `${v > 0 ? "+" : ""}${v.toFixed(2)}%`;
const price = (v: number) => v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/**
 * Heat map of index, sector and cross-asset ETFs by today's % change. Shown only to the site's
 * owner (the admin): Finnhub's free key is for personal use, so the data isn't shown to other
 * members or visitors.
 */
export async function MarketMap() {
  if (!(await viewerIsAdmin())) return null;
  const data = await getEtfQuotes();

  if (!data.ok) {
    return (
      <div className="border border-line bg-glass p-4 text-sm text-muted">
        {data.reason === "no-key" ? (
          <>The market map needs a free Finnhub API key. Add <code className="text-fg">FINNHUB_API_KEY</code> to the Vercel project&apos;s environment variables, then redeploy.</>
        ) : (
          <>Finnhub isn&apos;t returning quotes right now. The map will fill in on its own once it does.</>
        )}
      </div>
    );
  }

  const groups = groupQuotes(data.quotes);
  const asOf = Math.max(...data.quotes.map((q) => q.time));
  const asOfText = asOf
    ? new Date(asOf * 1000).toLocaleString("en-US", { timeZone: APP_TIMEZONE, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })
    : null;

  return (
    <div className="space-y-5">
      {groups.map(([group, quotes]) => (
        <div key={group}>
          <h3 className="mb-2 font-display text-[10px] uppercase tracking-[0.18em] text-subtle">{group}</h3>
          <div className={`grid gap-[2px] ${group === "Sectors" ? "grid-cols-3 sm:grid-cols-4 lg:grid-cols-6" : "grid-cols-2 sm:grid-cols-3 lg:grid-cols-6"}`}>
            {quotes.map((q) => <Tile key={q.symbol} q={q} />)}
          </div>
        </div>
      ))}

      <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-subtle">
        <div className="flex items-center gap-2 tabular-nums">
          <span>-{FULL_AT}%</span>
          <span className="h-2 w-36 rounded-[2px]" style={{ background: "linear-gradient(90deg, var(--color-viz-neg), var(--color-viz-mid), var(--color-viz-pos))" }} />
          <span>+{FULL_AT}%</span>
          <span className="ml-1">or more</span>
        </div>
        <span>
          {asOfText ? `Last trade ${asOfText} Arizona time. ` : ""}Quotes from <a className="hover:text-fg" href="https://finnhub.io" target="_blank" rel="noreferrer">Finnhub</a>, refreshed about every minute; may be delayed.
        </span>
      </div>

      <details className="text-sm">
        <summary className="cursor-pointer text-xs text-subtle hover:text-fg">Show as a table</summary>
        <table className="mt-2 w-full tabular-nums">
          <thead className="text-left font-display text-[10px] uppercase tracking-[0.15em] text-subtle">
            <tr><th className="py-1.5 pr-3">ETF</th><th className="py-1.5 pr-3">Tracks</th><th className="py-1.5 pr-3 text-right">Price</th><th className="py-1.5 pr-3 text-right">Change</th><th className="py-1.5 text-right">Day range</th></tr>
          </thead>
          <tbody>
            {groups.flatMap(([, qs]) => qs).map((q) => (
              <tr key={q.symbol} className="border-t border-line">
                <td className="py-1.5 pr-3 font-semibold">{q.symbol}</td><td className="py-1.5 pr-3 text-muted">{q.name}</td>
                <td className="py-1.5 pr-3 text-right">{price(q.price)}</td>
                <td className="py-1.5 pr-3 text-right">{pct(q.changePct)}</td>
                <td className="py-1.5 text-right text-muted">{price(q.low)} – {price(q.high)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}

function Tile({ q }: { q: EtfQuote }) {
  const { bg, fg } = tileColor(q.changePct);
  const detail = `${q.symbol} (${q.name}): ${price(q.price)}, ${q.change >= 0 ? "+" : ""}${q.change.toFixed(2)} (${pct(q.changePct)}). Day range ${price(q.low)} to ${price(q.high)}.`;
  return (
    <div tabIndex={0} aria-label={detail} title={detail} style={{ background: bg, color: fg }}
      className="group relative flex h-20 flex-col justify-between rounded-[2px] p-2.5 outline-none transition-[filter] hover:brightness-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-fg">
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-display text-sm font-bold tracking-wider">{q.symbol}</span>
        <span className="text-sm font-semibold tabular-nums">{pct(q.changePct)}</span>
      </div>
      <div className="flex items-baseline justify-between gap-2 text-[11px] opacity-80">
        <span className="truncate">{q.name}</span>
        <span className="tabular-nums">{price(q.price)}</span>
      </div>
    </div>
  );
}

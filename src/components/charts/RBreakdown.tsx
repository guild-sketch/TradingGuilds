import { fmtR, type RBucket } from "@/lib/backtest";

/**
 * Backtest results per group, in R. The bar shows average R (the fair comparison between
 * groups of different sizes), growing right for profit (ice) and left for loss (red) from a
 * shared zero line. The numbers sit beside the bar, so the table is also the accessible view.
 */
export function RBreakdown({ title, note, buckets }: { title: string; note?: string; buckets: RBucket[] }) {
  const max = Math.max(0.5, ...buckets.map((b) => Math.abs(b.avgR ?? 0)));
  return (
    <figure className="border border-line bg-glass">
      <figcaption className="border-b border-line px-4 py-3">
        <div className="font-display text-[10px] uppercase tracking-[0.18em] text-ice">{title}</div>
        {note && <p className="mt-1 text-xs text-subtle">{note}</p>}
      </figcaption>
      {buckets.length === 0 ? (
        <p className="px-4 py-3 text-sm text-subtle">Nothing logged here yet.</p>
      ) : (
        <table className="w-full text-sm">
          <thead className="text-left font-display text-[9px] uppercase tracking-[0.15em] text-subtle">
            <tr>
              <th className="px-4 pb-1 pt-2.5 font-medium">Group</th>
              <th className="px-2 pb-1 pt-2.5 text-right font-medium">Trades</th>
              <th className="px-2 pb-1 pt-2.5 text-right font-medium">Win</th>
              <th className="px-2 pb-1 pt-2.5 text-right font-medium">Total</th>
              <th className="px-2 pb-1 pt-2.5 text-right font-medium">Avg R</th>
              <th className="w-28 px-4 pb-1 pt-2.5"><span className="sr-only">Average R bar</span></th>
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {buckets.map((b) => {
              const v = b.avgR ?? 0;
              const pct = (Math.abs(v) / max) * 50;
              return (
                <tr key={b.key} className="border-t border-line">
                  <td className="px-4 py-2">{b.key}</td>
                  <td className="px-2 py-2 text-right text-muted">{b.trades}</td>
                  <td className="px-2 py-2 text-right text-muted">{b.winRate == null ? "—" : `${Math.round(b.winRate * 100)}%`}</td>
                  <td className="px-2 py-2 text-right text-muted">{fmtR(b.totalR, 1)}</td>
                  <td className="px-2 py-2 text-right">{fmtR(b.avgR)}</td>
                  <td className="px-4 py-2" aria-hidden>
                    <div className="relative h-2">
                      <div className="absolute inset-y-[-3px] left-1/2 w-px bg-viz-axis" />
                      {v !== 0 && (
                        <div
                          className={`absolute inset-y-0 ${v > 0 ? "left-1/2 rounded-r-[4px] bg-viz-pos" : "right-1/2 rounded-l-[4px] bg-viz-neg"}`}
                          style={{ width: `${Math.max(pct, 1.5)}%` }}
                        />
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </figure>
  );
}

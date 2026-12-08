import Link from "next/link";
import { Suspense } from "react";
import { Nav } from "@/components/Nav";
import { createClient } from "@/lib/supabase/server";
import { money, resultFor, type TradeRow } from "@/lib/trades";
import { TRADE_SELECT } from "@/lib/journal-data";

export default function JournalPage() {
  return (
    <main className="mx-auto w-full max-w-5xl flex-1 p-6">
      <Suspense fallback={<p className="text-zinc-500">Loading…</p>}>
        <JournalBody />
      </Suspense>
    </main>
  );
}

async function JournalBody() {
  const supabase = await createClient();
  const [{ data: claims }, { data }] = await Promise.all([
    supabase.auth.getClaims(),
    supabase.from("trades").select(TRADE_SELECT).order("entry_time", { ascending: false }).limit(200),
  ]);
  const trades = ((data ?? []) as TradeRow[]).map((t) => ({ t, r: resultFor(t) }));
  const live = trades.filter(({ t }) => !t.is_backtest);
  const closed = live.filter(({ r }) => r.status === "closed");
  const net = closed.reduce((s, { r }) => s + r.netPnl, 0);
  const wins = closed.filter(({ r }) => r.netPnl > 0).length;
  const rs = closed.map(({ r }) => r.rMultiple).filter((x): x is number => x != null);
  const avgR = rs.length ? rs.reduce((a, b) => a + b, 0) / rs.length : null;

  return (
    <>
      <Nav email={claims?.claims?.email as string | undefined} />
      <div className="mb-6 grid grid-cols-2 gap-4 md:grid-cols-4">
        <Stat title="Net P&L (live)" value={money(net)} tone={net >= 0 ? "pos" : "neg"} />
        <Stat title="Closed trades" value={String(closed.length)} />
        <Stat title="Win rate" value={closed.length ? `${Math.round((wins / closed.length) * 100)}%` : "—"} />
        <Stat title="Average R" value={avgR != null ? avgR.toFixed(2) : "—"} />
      </div>

      {trades.length === 0 ? (
        <p className="text-zinc-400">No trades yet. <Link href="/journal/new" className="text-emerald-400">Log your first one.</Link></p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-zinc-800">
          <table className="w-full text-sm">
            <thead className="bg-zinc-900 text-left text-xs uppercase text-zinc-400">
              <tr>
                <th className="px-3 py-2">Date</th><th className="px-3 py-2">Contract</th><th className="px-3 py-2">Side</th>
                <th className="px-3 py-2 text-right">Size</th><th className="px-3 py-2">Setup</th>
                <th className="px-3 py-2 text-right">R</th><th className="px-3 py-2 text-right">Net</th><th className="px-3 py-2">Plan</th>
              </tr>
            </thead>
            <tbody>
              {trades.map(({ t, r }) => (
                <tr key={t.id} className="border-t border-zinc-800 hover:bg-zinc-900">
                  <td className="px-3 py-2">
                    <Link href={`/journal/${t.id}`} className="hover:underline">{new Date(t.entry_time).toLocaleString([], { dateStyle: "short", timeStyle: "short" })}</Link>
                    {t.is_backtest && <span className="ml-2 rounded bg-zinc-800 px-1.5 text-xs text-zinc-400">backtest</span>}
                  </td>
                  <td className="px-3 py-2">{t.instrument}</td>
                  <td className={`px-3 py-2 capitalize ${t.direction === "long" ? "text-emerald-400" : "text-red-400"}`}>{t.direction}</td>
                  <td className="px-3 py-2 text-right">{t.contracts}</td>
                  <td className="px-3 py-2 text-zinc-400">{[t.timeframe_pair, t.entry_candle].filter(Boolean).join(" · ") || "—"}</td>
                  <td className="px-3 py-2 text-right">{r.rMultiple ?? "—"}</td>
                  <td className={`px-3 py-2 text-right ${r.status === "open" ? "text-zinc-500" : r.netPnl >= 0 ? "text-emerald-400" : "text-red-400"}`}>
                    {r.status === "open" ? "open" : money(r.netPnl)}{r.status === "partial" ? "*" : ""}
                  </td>
                  <td className="px-3 py-2">{t.followed_plan == null ? "—" : t.followed_plan ? "✓" : "✗"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

function Stat({ title, value, tone }: { title: string; value: string; tone?: "pos" | "neg" }) {
  return (
    <div className="rounded-lg border border-zinc-800 bg-zinc-900 p-4">
      <div className="text-xs uppercase text-zinc-400">{title}</div>
      <div className={`mt-1 text-xl font-semibold ${tone === "pos" ? "text-emerald-400" : tone === "neg" ? "text-red-400" : ""}`}>{value}</div>
    </div>
  );
}

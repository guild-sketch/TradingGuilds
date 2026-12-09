import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Nav } from "@/components/Nav";
import { SessionForm } from "@/components/SessionForm";
import { fmtR, summarizeR, type SessionRow } from "@/lib/backtest";
import { TRADE_SELECT } from "@/lib/journal-data";
import type { StatRow } from "@/lib/stats";
import { createClient } from "@/lib/supabase/server";
import { fmtDateTime } from "@/lib/time";
import { resultFor, type TradeRow } from "@/lib/trades";

export const metadata: Metadata = { title: "Backtest · Trading Guild" };

export default function BacktestPage() {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 p-6">
      <Suspense fallback={<p className="text-subtle">Loading…</p>}>
        <Sessions />
      </Suspense>
    </main>
  );
}

const fmtDay = (ymd: string | null) => (ymd ? fmtDateTime(ymd + "T12:00:00Z", { month: "short", day: "numeric", year: "numeric" }) : "…");

async function Sessions() {
  const supabase = await createClient();
  const [{ data: claims }, { data: sessionData }, { data: tradeData }] = await Promise.all([
    supabase.auth.getClaims(),
    supabase.from("backtest_sessions").select("*").order("created_at", { ascending: false }),
    supabase.from("trades").select(TRADE_SELECT).not("backtest_session_id", "is", null).limit(10000),
  ]);
  const sessions = (sessionData ?? []) as SessionRow[];
  const bySession = new Map<string, StatRow[]>();
  for (const t of (tradeData ?? []) as TradeRow[]) {
    const k = t.backtest_session_id!;
    bySession.set(k, [...(bySession.get(k) ?? []), { t, r: resultFor(t) }]);
  }

  return (
    <>
      <Nav email={claims?.claims?.email as string | undefined} />
      <div className="mb-8 max-w-3xl">
        <h1 className="text-3xl font-bold tracking-wider">Backtest</h1>
        <p className="mt-2 text-muted">
          Replay the market, log every setup the model gives you, and see whether it holds up. Results are in R, so
          MES and MNQ sessions compare fairly. Backtest trades never touch your live stats or daily reviews.
        </p>
      </div>

      <ol className="mb-10 grid gap-3 text-sm md:grid-cols-3">
        {[
          ["Ask one question", "Start a session for a single idea, such as C4 entries in NY AM. Mixing ideas hides which one works."],
          ["Replay and log everything", "Step through NinjaTrader Playback (or any replay) and log every valid setup, losers included. Skipping losers is the fastest way to fool yourself."],
          ["Judge at 30+", "Under about 30 trades, luck dominates. Each session shows the likely range of its true average, so you can see when it has narrowed enough."],
        ].map(([t, d], i) => (
          <li key={t} className="border border-line bg-glass p-4">
            <div className="font-display text-[10px] uppercase tracking-[0.18em] text-ice">Step {i + 1} · {t}</div>
            <p className="mt-2 text-muted">{d}</p>
          </li>
        ))}
      </ol>

      <p className="-mt-6 mb-10 text-sm text-muted">
        Replaying on this site? <Link href="/backtest/data" className="text-ice-light hover:text-fg">Add NinjaTrader market data</Link>, then open a session and choose Bar replay.
      </p>

      <details open={sessions.length === 0} className="group mb-10 border border-line bg-glass">
        <summary className="cursor-pointer list-none px-5 py-4 font-display text-[11px] uppercase tracking-[0.18em] text-ice-light hover:text-fg">
          <span className="group-open:hidden">+ New session</span><span className="hidden group-open:inline">New session</span>
        </summary>
        <div className="border-t border-line p-5"><SessionForm /></div>
      </details>

      {sessions.length === 0 ? (
        <p className="text-muted">No sessions yet. Start one above.</p>
      ) : (
        <div className="overflow-x-auto border border-line">
          <table className="w-full text-sm">
            <thead className="bg-glass text-left font-display text-[10px] uppercase tracking-[0.15em] text-subtle">
              <tr>
                <th className="px-4 py-2.5 font-medium">Session</th>
                <th className="px-3 py-2.5 font-medium">Contract</th>
                <th className="px-3 py-2.5 font-medium">Market dates</th>
                <th className="px-3 py-2.5 text-right font-medium">Trades</th>
                <th className="px-3 py-2.5 text-right font-medium">Win</th>
                <th className="px-3 py-2.5 text-right font-medium">Avg R</th>
                <th className="px-3 py-2.5 text-right font-medium">Total</th>
                <th className="px-4 py-2.5 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {sessions.map((s) => {
                const sum = summarizeR(bySession.get(s.id) ?? []);
                return (
                  <tr key={s.id} className="border-t border-line hover:bg-white/[0.03]">
                    <td className="px-4 py-2.5"><Link href={`/backtest/${s.id}`} className="text-fg hover:text-ice-light">{s.name}</Link></td>
                    <td className="px-3 py-2.5 text-muted">{s.instrument ?? "Both"}</td>
                    <td className="px-3 py-2.5 text-muted">{s.period_start || s.period_end ? `${fmtDay(s.period_start)} – ${fmtDay(s.period_end)}` : "—"}</td>
                    <td className="px-3 py-2.5 text-right">{sum.trades}{sum.open ? <span className="text-subtle"> +{sum.open} open</span> : null}</td>
                    <td className="px-3 py-2.5 text-right text-muted">{sum.winRate == null ? "—" : `${Math.round(sum.winRate * 100)}%`}</td>
                    <td className={`px-3 py-2.5 text-right ${sum.avgR == null ? "" : sum.avgR > 0 ? "text-gain" : sum.avgR < 0 ? "text-loss" : ""}`}>{fmtR(sum.avgR)}</td>
                    <td className="px-3 py-2.5 text-right text-muted">{sum.trades ? fmtR(sum.totalR, 1) : "—"}</td>
                    <td className="px-4 py-2.5 text-muted">{s.status === "done" ? "Done" : "Logging"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

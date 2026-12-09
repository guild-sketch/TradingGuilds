import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Breakdown } from "@/components/charts/Breakdown";
import { EquityChart } from "@/components/charts/EquityChart";
import { Heatmap } from "@/components/charts/Heatmap";
import { Nav } from "@/components/Nav";
import { dayKey } from "@/lib/calendar";
import { TRADE_SELECT } from "@/lib/journal-data";
import { shiftDay } from "@/lib/review";
import { breakdown, equityCurve, heatmap, localParts, summarize, timeSlots, WEEKDAYS, type Bucket, type StatRow } from "@/lib/stats";
import { createClient } from "@/lib/supabase/server";
import { APP_TIMEZONE, dayBoundary, fmtDateTime } from "@/lib/time";
import { MISTAKES, EMOTIONS, money, resultFor, SESSIONS, TIMEFRAME_PAIRS, type TradeRow } from "@/lib/trades";

export const metadata: Metadata = { title: "Stats · Trading Guild" };

const RANGES = [
  { key: "all", label: "All time" },
  { key: "30", label: "Last 30 days" },
  { key: "90", label: "Last 90 days" },
  { key: "ytd", label: "This year" },
] as const;
const NOT_SET = "Not set";
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || "";

export default function StatsPage({ searchParams }: PageProps<"/stats">) {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 p-6">
      <Suspense fallback={<p className="text-subtle">Loading…</p>}>
        <Stats searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Stats({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const kind = ["live", "backtest", "all"].includes(one(sp.kind)) ? one(sp.kind) : "live";
  const instrument = ["MES", "MNQ"].includes(one(sp.instrument)) ? one(sp.instrument) : "";
  const range = RANGES.some((r) => r.key === one(sp.range)) ? one(sp.range) : "all";

  const supabase = await createClient(); // also marks this render as per-request, so "today" is fresh
  const today = dayKey(new Date().toISOString(), APP_TIMEZONE);
  const from = range === "30" ? shiftDay(today, -29) : range === "90" ? shiftDay(today, -89) : range === "ytd" ? today.slice(0, 4) + "-01-01" : null;

  let q = supabase.from("trades").select(TRADE_SELECT).order("entry_time").limit(5000);
  if (kind === "live") q = q.eq("is_backtest", false);
  if (kind === "backtest") q = q.eq("is_backtest", true);
  if (instrument) q = q.eq("instrument", instrument);
  if (from) q = q.gte("entry_time", dayBoundary(from, "start")!);
  const [{ data: claims }, { data }] = await Promise.all([supabase.auth.getClaims(), q]);

  const rows: StatRow[] = ((data ?? []) as TradeRow[]).map((t) => ({ t, r: resultFor(t) }));
  const closed = rows.filter(({ r }) => r.status === "closed");
  const s = summarize(rows);
  const curve = equityCurve(rows).map((p) => ({ n: p.n, label: fmtDateTime(p.time, { month: "short", day: "numeric" }), pnl: p.pnl, cum: p.cum }));

  // Heat maps
  const local = new Map(closed.map(({ t }) => [t.id, localParts(t.entry_time, APP_TIMEZONE)]));
  const slots = timeSlots(closed.map(({ t }) => local.get(t.id)!.minutes));
  const timeHeat = heatmap(rows, ({ t }) => WEEKDAYS[local.get(t.id)?.weekday ?? 0], ({ t }) => slots.keyOf(local.get(t.id)?.minutes ?? 0), WEEKDAYS, slots.order, true);
  const setupHeat = heatmap(rows, ({ t }) => t.session ?? NOT_SET, ({ t }) => t.timeframe_pair ?? NOT_SET, [...SESSIONS, NOT_SET], [...TIMEFRAME_PAIRS, NOT_SET]);

  // Breakdowns
  const planLabel = (v: boolean | null) => (v === true ? "Followed plan" : v === false ? "Broke plan" : NOT_SET);
  const byPlan = breakdown(rows, ({ t }) => [planLabel(t.followed_plan)], ["Followed plan", "Broke plan", NOT_SET]);
  const bySession = breakdown(rows, ({ t }) => [t.session ?? NOT_SET], [...SESSIONS, NOT_SET]);
  const byPair = breakdown(rows, ({ t }) => [t.timeframe_pair ?? NOT_SET], [...TIMEFRAME_PAIRS, NOT_SET]);
  const byCandle = breakdown(rows, ({ t }) => [t.entry_candle === "other" ? "Other" : t.entry_candle ?? NOT_SET], ["C3", "C4", "Other", NOT_SET]);
  const byContract = breakdown(rows, ({ t }) => [`${t.instrument} ${t.direction}`], ["MES long", "MES short", "MNQ long", "MNQ short"]);
  const byMistake = breakdown(rows, ({ t }) => t.mistakes, MISTAKES);
  const byEmotion = breakdown(rows, ({ t }) => t.emotions, EMOTIONS);

  const insights = buildInsights(s.trades, byPlan, byMistake, rows, timeHeat);
  const sel = "border border-line-strong bg-ink px-2 py-1.5 text-sm";

  return (
    <>
      <Nav email={claims?.claims?.email as string | undefined} />
      <div className="mb-6">
        <h1 className="text-3xl font-bold tracking-wider">Stats</h1>
        <p className="mt-2 text-muted">Closed trades only. Times are Arizona time.</p>
      </div>

      <form method="get" className="mb-8 flex flex-wrap items-center gap-2">
        <select name="range" defaultValue={range} className={sel} aria-label="Date range">
          {RANGES.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}
        </select>
        <select name="kind" defaultValue={kind} className={sel} aria-label="Live or backtest">
          <option value="live">Live</option><option value="backtest">Backtest</option><option value="all">Live + backtest</option>
        </select>
        <select name="instrument" defaultValue={instrument} className={sel} aria-label="Contract">
          <option value="">Both contracts</option><option>MES</option><option>MNQ</option>
        </select>
        <button className="border border-line-strong px-3 py-1.5 text-sm hover:bg-white/5">Apply</button>
        <Link href="/stats" className="px-2 py-1.5 text-sm text-subtle hover:text-fg">Reset</Link>
      </form>

      {s.trades === 0 ? (
        <p className="text-muted">
          No closed trades in this view. <Link href="/journal/new" className="text-ice-light hover:text-fg">Log a trade</Link> or{" "}
          <Link href="/journal/import" className="text-ice-light hover:text-fg">import from NinjaTrader</Link>.
        </p>
      ) : (
        <div className="space-y-10">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
            <Stat title="Net P&L" value={money(s.net)} tone={s.net > 0 ? "pos" : s.net < 0 ? "neg" : undefined} sub={`${s.trades} closed trades`} />
            <Stat title="Win rate" value={s.winRate == null ? "—" : `${Math.round(s.winRate * 100)}%`} sub={`${s.wins} won · ${s.trades - s.wins} lost`} />
            <Stat title="Profit factor" value={s.profitFactor == null ? "—" : s.profitFactor.toFixed(2)} sub="Gross won ÷ gross lost" />
            <Stat title="Average R" value={s.avgR == null ? "—" : s.avgR.toFixed(2)} sub="Trades with a stop" />
            <Stat title="Per trade" value={s.expectancy == null ? "—" : money(s.expectancy)} sub={`Avg win ${s.avgWin == null ? "—" : money(s.avgWin)} · loss ${s.avgLoss == null ? "—" : money(s.avgLoss)}`} />
            <Stat title="Max drawdown" value={s.maxDrawdown ? money(-s.maxDrawdown) : "$0.00"} tone={s.maxDrawdown ? "neg" : undefined} sub="Peak to trough" />
          </div>

          {insights.length > 0 && (
            <section className="border border-line bg-glass px-5 py-4">
              <div className="mb-2 font-display text-[10px] uppercase tracking-[0.18em] text-ice">What stands out</div>
              <ul className="space-y-1.5 text-sm text-fg/90">
                {insights.map((t) => <li key={t} className="flex gap-2"><span className="text-ice">›</span>{t}</li>)}
              </ul>
            </section>
          )}

          <EquityChart points={curve} />

          <div className="space-y-6">
            <Heatmap title="When you trade best" rowLabel="Day"
              subtitle={`Day of week × entry time (${slots.size === 30 ? "30-minute" : "hourly"} slots, Arizona time). Outlined squares had no trades.`}
              heat={timeHeat} />
            <Heatmap title="Setups that pay" rowLabel="Session"
              subtitle="Session × timeframe pair. Shows which combinations of the fractal model work for you."
              heat={setupHeat} />
          </div>

          <div className="grid gap-6 md:grid-cols-2">
            <Breakdown title="Followed plan vs broke plan" note="The number that matters most: does the plan beat improvising?" buckets={byPlan} />
            <Breakdown title="Entry candle" buckets={byCandle} />
            <Breakdown title="Session" buckets={bySession} />
            <Breakdown title="Timeframe pair" buckets={byPair} />
            <Breakdown title="Contract and direction" buckets={byContract} />
            <Breakdown title="Mistakes" note="A trade with two mistakes counts under both." buckets={byMistake} />
            <Breakdown title="Emotions" note="As logged on each trade." buckets={byEmotion} />
          </div>
        </div>
      )}
    </>
  );
}

/** A few plain-English observations, each backed by enough trades to be worth saying. */
function buildInsights(trades: number, byPlan: Bucket[], byMistake: Bucket[], rows: StatRow[], timeHeat: ReturnType<typeof heatmap>) {
  const out: string[] = [];
  const followed = byPlan.find((b) => b.key === "Followed plan");
  const broke = byPlan.find((b) => b.key === "Broke plan");
  if (followed && broke) {
    out.push(`Followed-plan trades netted ${money(followed.net)} over ${followed.trades} (avg ${followed.avgR ?? "—"}R). Broken-plan trades netted ${money(broke.net)} over ${broke.trades} (avg ${broke.avgR ?? "—"}R).`);
  }
  const withMistake = rows.filter(({ t, r }) => r.status === "closed" && t.mistakes.length > 0);
  if (withMistake.length) {
    const cost = withMistake.reduce((s, { r }) => s + r.netPnl, 0);
    const worst = [...byMistake].sort((a, b) => a.net - b.net)[0];
    out.push(`Trades with a logged mistake netted ${money(Math.round(cost * 100) / 100)} over ${withMistake.length}${worst && worst.net < 0 ? `; the costliest was "${worst.key}" at ${money(worst.net)}` : ""}.`);
  }
  const slots = Object.entries(timeHeat.cells).filter(([, c]) => c.trades >= 3).sort(([, a], [, b]) => b.net - a.net);
  if (slots.length >= 2) {
    const [bk, best] = slots[0];
    const [wk, worst] = slots[slots.length - 1];
    out.push(`Best time slot with 3+ trades: ${bk.replace("|", " ")} (${money(best.net)} over ${best.trades}). Weakest: ${wk.replace("|", " ")} (${money(worst.net)} over ${worst.trades}).`);
  }
  if (trades < 30) out.push(`Only ${trades} closed trade${trades === 1 ? "" : "s"} so far, so treat these patterns as early hints rather than rules.`);
  return out;
}

function Stat({ title, value, tone, sub }: { title: string; value: string; tone?: "pos" | "neg"; sub?: string }) {
  return (
    <div className="border border-line bg-glass p-4">
      <div className="font-display text-[10px] uppercase tracking-[0.18em] text-subtle">{title}</div>
      <div className={`mt-2 font-display text-xl font-semibold tracking-wide ${tone === "pos" ? "text-gain" : tone === "neg" ? "text-loss" : ""}`}>{value}</div>
      {sub && <div className="mt-1 text-[11px] text-subtle">{sub}</div>}
    </div>
  );
}

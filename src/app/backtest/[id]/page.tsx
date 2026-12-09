import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { deleteSession } from "@/app/backtest/actions";
import { BacktestLogger } from "@/components/BacktestLogger";
import { EquityChart } from "@/components/charts/EquityChart";
import { RBreakdown } from "@/components/charts/RBreakdown";
import { Nav } from "@/components/Nav";
import { SessionHeader } from "@/components/SessionForm";
import {
  BIAS_ORDER, biasFit, fmtR, rBreakdown, rCurve, RULES_ORDER, rulesFit, summarizeR, verdict, type RSummary, type SessionRow,
} from "@/lib/backtest";
import { loadFormData, TRADE_SELECT } from "@/lib/journal-data";
import type { StatRow } from "@/lib/stats";
import { fmtDateTime } from "@/lib/time";
import { resultFor, SESSIONS, TIMEFRAME_PAIRS, type TradeRow } from "@/lib/trades";

export const metadata: Metadata = { title: "Backtest session · Trading Guild" };

const NOT_SET = "Not set";
const pct = (v: number) => `${Math.round(v * 100)}%`;

export default function SessionPage({ params }: PageProps<"/backtest/[id]">) {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 p-6">
      <Suspense fallback={<p className="text-subtle">Loading…</p>}>
        <Session params={params} />
      </Suspense>
    </main>
  );
}

async function Session({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { supabase, checklistItems, email } = await loadFormData();
  const { data: sessionData } = await supabase.from("backtest_sessions").select("*").eq("id", id).maybeSingle();
  if (!sessionData) notFound();
  const session = sessionData as SessionRow;

  let liveQ = supabase.from("trades").select(TRADE_SELECT).eq("is_backtest", false).limit(5000);
  if (session.instrument) liveQ = liveQ.eq("instrument", session.instrument);
  const [{ data: tradeData }, { data: liveData }] = await Promise.all([
    supabase.from("trades").select(TRADE_SELECT).eq("backtest_session_id", id).order("entry_time"),
    liveQ,
  ]);
  const rows: StatRow[] = ((tradeData ?? []) as TradeRow[]).map((t) => ({ t, r: resultFor(t) }));
  const live = summarizeR(((liveData ?? []) as TradeRow[]).map((t) => ({ t, r: resultFor(t) })));
  const s = summarizeR(rows);
  const v = verdict(s);
  const curve = rCurve(rows).map((p) => ({ n: p.n, label: fmtDateTime(p.time, { month: "short", day: "numeric" }), pnl: p.r, cum: p.cum }));

  const byCandle = rBreakdown(rows, ({ t }) => (t.entry_candle === "other" ? "Other" : t.entry_candle ?? NOT_SET), ["C3", "C4", "Other", NOT_SET]);
  const bySession = rBreakdown(rows, ({ t }) => t.session ?? NOT_SET, [...SESSIONS, NOT_SET]);
  const byPair = rBreakdown(rows, ({ t }) => t.timeframe_pair ?? NOT_SET, [...TIMEFRAME_PAIRS, NOT_SET]);
  const byBias = rBreakdown(rows, ({ t }) => biasFit(t), BIAS_ORDER);
  const byRules = rBreakdown(rows, ({ t }) => rulesFit(t.checklist), RULES_ORDER);
  const byDirection = rBreakdown(rows, ({ t }) => (t.direction === "long" ? "Long" : "Short"), ["Long", "Short"]);

  return (
    <>
      <Nav email={email} />
      <Link href="/backtest" className="mb-4 inline-block text-sm text-subtle hover:text-fg">← All sessions</Link>
      <div className="space-y-8">
        <SessionHeader session={session} />

        {session.status === "open" && (
          <Link href={`/backtest/${session.id}/replay`}
            className="flex items-center justify-between border border-ice/40 bg-ice/10 px-5 py-4 transition-colors hover:border-ice">
            <span>
              <span className="block font-display text-[11px] uppercase tracking-[0.18em] text-ice-light">Bar replay</span>
              <span className="text-sm text-muted">Step through your NinjaTrader data on two timeframes and trade it from the chart. Trades log here automatically.</span>
            </span>
            <span className="font-display text-lg text-ice-light">›</span>
          </Link>
        )}

        {session.status === "open" ? (
          <BacktestLogger sessionId={session.id} lockedInstrument={session.instrument} startDay={session.period_start} checklistItems={checklistItems} />
        ) : (
          <p className="border border-line bg-glass px-5 py-3 text-sm text-muted">This session is marked done. Edit it and set it back to “Still logging” to add more setups.</p>
        )}

        {s.trades + s.open + s.unmeasured === 0 ? (
          <p className="text-muted">No setups logged yet. Results appear here as you log them.</p>
        ) : (
          <>
            <section className={`border px-5 py-4 ${v.tone === "edge" ? "border-ice/60 bg-ice/10" : v.tone === "negative" ? "border-loss/50 bg-loss/10" : "border-line bg-glass"}`}>
              <div className="mb-1 font-display text-[10px] uppercase tracking-[0.18em] text-ice">Where this stands</div>
              <p className="text-sm text-fg/90">{v.text}</p>
              {(s.open > 0 || s.unmeasured > 0) && (
                <p className="mt-1 text-xs text-subtle">
                  {s.open > 0 && `${s.open} still open (no exit yet). `}
                  {s.unmeasured > 0 && `${s.unmeasured} closed without a stop, so not counted in R.`}
                </p>
              )}
            </section>

            {s.trades > 0 && (
              <>
                <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
                  <Stat title="Trades" value={String(s.trades)} sub={`${s.wins} won · ${s.losses} lost${s.scratches ? ` · ${s.scratches} flat` : ""}`} />
                  <Stat title="Win rate" value={s.winRate == null ? "—" : pct(s.winRate)} sub={s.winRange ? `Likely ${pct(s.winRange[0])}–${pct(s.winRange[1])}` : undefined} />
                  <Stat title="Average R" value={fmtR(s.avgR)} tone={tone(s.avgR)} sub={s.avgRange ? `Likely ${fmtR(s.avgRange[0])} to ${fmtR(s.avgRange[1])}` : "Needs 2+ trades for a range"} />
                  <Stat title="Total" value={fmtR(s.totalR, 1)} tone={tone(s.totalR)} sub={`Avg win ${fmtR(s.avgWinR)} · loss ${fmtR(s.avgLossR)}`} />
                  <Stat title="Profit factor" value={s.profitFactor == null ? "—" : s.profitFactor.toFixed(2)} sub="R won ÷ R lost" />
                  <Stat title="Max drawdown" value={s.maxDrawdownR ? fmtR(-s.maxDrawdownR, 1) : "0R"} tone={s.maxDrawdownR ? "neg" : undefined} sub={`Longest losing run: ${s.longestLosingRun}`} />
                </div>
                <p className="-mt-5 text-xs text-subtle">“Likely” ranges are rough 95% ranges for the true value. They narrow as you log more.</p>

                <Comparison s={s} live={live} scope={session.instrument} />

                <EquityChart points={curve} unit="r" title="R curve" subtitle="Running total in R, one step per measured setup, in replayed-market order." />

                <div className="grid gap-6 md:grid-cols-2">
                  <RBreakdown title="Entry candle" buckets={byCandle} />
                  <RBreakdown title="With or against the HTF bias" buckets={byBias} />
                  <RBreakdown title="Checklist" note="From the rules you ticked on each setup." buckets={byRules} />
                  <RBreakdown title="Session" buckets={bySession} />
                  <RBreakdown title="Timeframe pair" buckets={byPair} />
                  <RBreakdown title="Direction" buckets={byDirection} />
                </div>
              </>
            )}

            <TradesTable rows={rows} />
          </>
        )}

        <details className="border-t border-line pt-6">
          <summary className="cursor-pointer text-sm text-subtle hover:text-loss">Delete this session…</summary>
          <form action={deleteSession} className="mt-3 flex flex-wrap items-center gap-4">
            <input type="hidden" name="id" value={session.id} />
            <p className="text-sm text-muted">
              This deletes the session and its {rows.length} logged setup{rows.length === 1 ? "" : "s"}, with any screenshots. It can’t be undone.
            </p>
            <button className="border border-loss/60 px-3 py-1.5 text-sm text-loss hover:bg-loss/15">Delete session</button>
          </form>
        </details>
      </div>
    </>
  );
}

const tone = (v: number | null) => (v == null || v === 0 ? undefined : v > 0 ? "pos" : "neg");

/** This session beside the live trades in the same contract scope, in R. */
function Comparison({ s, live, scope }: { s: RSummary; live: RSummary; scope: string | null }) {
  if (live.trades === 0) return null;
  const gap = s.avgR != null && live.avgR != null ? Math.round((live.avgR - s.avgR) * 100) / 100 : null;
  const rowsOf: [string, string, string][] = [
    ["Measured trades", String(s.trades), String(live.trades)],
    ["Win rate", s.winRate == null ? "—" : pct(s.winRate), live.winRate == null ? "—" : pct(live.winRate)],
    ["Average R", fmtR(s.avgR), fmtR(live.avgR)],
    ["Profit factor", s.profitFactor?.toFixed(2) ?? "—", live.profitFactor?.toFixed(2) ?? "—"],
  ];
  return (
    <section className="border border-line bg-glass">
      <div className="border-b border-line px-4 py-3">
        <div className="font-display text-[10px] uppercase tracking-[0.18em] text-ice">Backtest vs live</div>
        <p className="mt-1 text-xs text-subtle">Your live trades{scope ? ` on ${scope}` : ""} with a stop, all setups, measured the same way.</p>
      </div>
      <table className="w-full max-w-xl text-sm tabular-nums">
        <thead className="text-left font-display text-[9px] uppercase tracking-[0.15em] text-subtle">
          <tr><th className="px-4 pb-1 pt-2.5 font-medium" /><th className="px-3 pb-1 pt-2.5 text-right font-medium">This session</th><th className="px-4 pb-1 pt-2.5 text-right font-medium">Live</th></tr>
        </thead>
        <tbody>
          {rowsOf.map(([k, a, b]) => (
            <tr key={k} className="border-t border-line"><td className="px-4 py-2 text-muted">{k}</td><td className="px-3 py-2 text-right">{a}</td><td className="px-4 py-2 text-right">{b}</td></tr>
          ))}
        </tbody>
      </table>
      {gap != null && s.trades >= 10 && live.trades >= 10 && (
        <p className="border-t border-line px-4 py-3 text-sm text-fg/90">
          {gap < 0
            ? `Live trades average ${fmtR(-gap)} per trade less than this replay. Some gap is normal, since replay has no slippage or nerves; a large one points at execution rather than the model.`
            : `Live trades average ${fmtR(gap)} per trade more than this replay, so this session's setups are not what's lifting your live results.`}
        </p>
      )}
    </section>
  );
}

function TradesTable({ rows }: { rows: StatRow[] }) {
  return (
    <section>
      <h2 className="mb-3 flex items-center gap-3 text-sm font-semibold tracking-[0.15em] before:h-3 before:w-0.5 before:bg-ice">Logged setups</h2>
      <div className="overflow-x-auto border border-line">
        <table className="w-full text-sm tabular-nums">
          <thead className="bg-glass text-left font-display text-[10px] uppercase tracking-[0.15em] text-subtle">
            <tr>
              <th className="px-3 py-2 font-medium">#</th>
              <th className="px-3 py-2 font-medium">Replayed time</th>
              <th className="px-3 py-2 font-medium">Side</th>
              <th className="px-3 py-2 font-medium">Candle</th>
              <th className="px-3 py-2 text-right font-medium">Entry</th>
              <th className="px-3 py-2 text-right font-medium">Stop</th>
              <th className="px-3 py-2 text-right font-medium">Exit</th>
              <th className="px-3 py-2 text-right font-medium">Result</th>
              <th className="px-3 py-2 font-medium">Rules</th>
              <th className="px-3 py-2 font-medium">Note</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ t, r }, i) => {
              const answers = Object.values(t.checklist ?? {});
              return (
                <tr key={t.id} className="border-t border-line hover:bg-white/[0.03]">
                  <td className="px-3 py-2 text-subtle"><Link href={`/journal/${t.id}`} className="hover:text-fg" title="Open to edit, scale out or add screenshots">{i + 1}</Link></td>
                  <td className="px-3 py-2"><Link href={`/journal/${t.id}`} className="hover:text-ice-light">{fmtDateTime(t.entry_time, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</Link></td>
                  <td className={`px-3 py-2 ${t.direction === "long" ? "text-ice-light" : "text-loss"}`}>{t.instrument} {t.direction}</td>
                  <td className="px-3 py-2 text-muted">{t.entry_candle === "other" ? "Other" : t.entry_candle ?? "—"}</td>
                  <td className="px-3 py-2 text-right">{Number(t.entry_price)}</td>
                  <td className="px-3 py-2 text-right text-muted">{t.stop_price == null ? "—" : Number(t.stop_price)}</td>
                  <td className="px-3 py-2 text-right text-muted">{r.avgExitPrice == null ? "open" : Math.round(r.avgExitPrice * 100) / 100}</td>
                  <td className={`px-3 py-2 text-right font-semibold ${r.rMultiple == null || r.status !== "closed" ? "text-subtle" : r.rMultiple > 0 ? "text-gain" : r.rMultiple < 0 ? "text-loss" : ""}`}>
                    {r.status !== "closed" ? "—" : fmtR(r.rMultiple)}
                  </td>
                  <td className="px-3 py-2 text-muted">{answers.length ? `${answers.filter(Boolean).length}/${answers.length}` : "—"}</td>
                  <td className="max-w-64 truncate px-3 py-2 text-muted" title={t.notes ?? undefined}>{t.notes ?? ""}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs text-subtle">Open a setup to scale out, add screenshots or delete it. It keeps its place in this session.</p>
    </section>
  );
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

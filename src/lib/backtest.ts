// Backtest results, measured in R (multiples of the risk taken), so sessions replayed at
// different sizes, on either contract, can be compared fairly. Pure functions, tested.

import type { StatRow } from "./stats";
import { closedAt } from "./trades";

export type SessionRow = {
  id: string;
  name: string;
  hypothesis: string | null;
  instrument: "MES" | "MNQ" | null;
  period_start: string | null;
  period_end: string | null;
  replay_tool: string | null;
  status: "open" | "done";
  conclusion: string | null;
  created_at: string;
  updated_at: string;
};

export const REPLAY_TOOLS = ["NinjaTrader Playback", "TradingView Replay", "Chart by hand"];

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Closed trades that had a stop, so their result can be expressed in R. */
export const measured = (rows: StatRow[]) => rows.filter(({ r }) => r.status === "closed" && r.rMultiple != null);

// Two-sided 95% critical values of Student's t for 1 to 30 degrees of freedom.
const T95 = [12.706, 4.303, 3.182, 2.776, 2.571, 2.447, 2.365, 2.306, 2.262, 2.228, 2.201, 2.179, 2.16, 2.145, 2.131,
  2.12, 2.11, 2.101, 2.093, 2.086, 2.08, 2.074, 2.069, 2.064, 2.06, 2.056, 2.052, 2.048, 2.045, 2.042];
/** Past 30 degrees of freedom, 1.96 + 2.4/df stays within 0.005 of the table value. */
export const t95 = (df: number) => (df < 1 ? NaN : df <= 30 ? T95[df - 1] : 1.96 + 2.4 / df);

/** Wilson score interval for a win rate: honest at small samples, unlike ± 2 standard errors. */
export function wilson(wins: number, n: number, z = 1.96): [number, number] | null {
  if (n === 0) return null;
  const p = wins / n;
  const d = 1 + (z * z) / n;
  const centre = (p + (z * z) / (2 * n)) / d;
  const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
  return [Math.max(0, centre - half), Math.min(1, centre + half)];
}

/** Rough 95% range for the true average R, from the t distribution. Needs two or more trades. */
export function meanInterval(xs: number[]): [number, number] | null {
  const n = xs.length;
  if (n < 2) return null;
  const mean = xs.reduce((a, b) => a + b, 0) / n;
  const sd = Math.sqrt(xs.reduce((s, x) => s + (x - mean) ** 2, 0) / (n - 1));
  const half = t95(n - 1) * (sd / Math.sqrt(n));
  return [r2(mean - half), r2(mean + half)];
}

export type RSummary = {
  trades: number;          // closed, with a stop
  unmeasured: number;      // closed without a stop: no R possible
  open: number;            // not closed yet (still being replayed)
  wins: number;
  losses: number;
  scratches: number;
  winRate: number | null;
  winRange: [number, number] | null;
  avgR: number | null;
  avgRange: [number, number] | null;
  totalR: number;
  profitFactor: number | null;
  avgWinR: number | null;
  avgLossR: number | null;
  maxDrawdownR: number;
  longestLosingRun: number;
};

export function summarizeR(rows: StatRow[]): RSummary {
  const m = measured(rows).sort((a, b) => closedAt(a.t).localeCompare(closedAt(b.t)));
  const rs = m.map(({ r }) => r.rMultiple!);
  const wins = rs.filter((x) => x > 0);
  const losses = rs.filter((x) => x < 0);
  const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
  let peak = 0, cum = 0, dd = 0, run = 0, longest = 0;
  for (const x of rs) {
    cum += x;
    peak = Math.max(peak, cum);
    dd = Math.max(dd, peak - cum);
    run = x < 0 ? run + 1 : 0;
    longest = Math.max(longest, run);
  }
  return {
    trades: rs.length,
    unmeasured: rows.filter(({ r }) => r.status === "closed" && r.rMultiple == null).length,
    open: rows.filter(({ r }) => r.status !== "closed").length,
    wins: wins.length,
    losses: losses.length,
    scratches: rs.length - wins.length - losses.length,
    winRate: rs.length ? wins.length / rs.length : null,
    winRange: wilson(wins.length, rs.length),
    avgR: rs.length ? r2(sum(rs) / rs.length) : null,
    avgRange: meanInterval(rs),
    totalR: r2(sum(rs)),
    profitFactor: losses.length ? r2(sum(wins) / -sum(losses)) : null,
    avgWinR: wins.length ? r2(sum(wins) / wins.length) : null,
    avgLossR: losses.length ? r2(sum(losses) / losses.length) : null,
    maxDrawdownR: r2(dd),
    longestLosingRun: longest,
  };
}

export type RPoint = { n: number; time: string; r: number; cum: number; id: string };

/** Running total of R across measured trades, in the order their results were booked. */
export function rCurve(rows: StatRow[]): RPoint[] {
  let cum = 0;
  return measured(rows)
    .sort((a, b) => closedAt(a.t).localeCompare(closedAt(b.t)))
    .map(({ t, r }, i) => {
      cum = r2(cum + r.rMultiple!);
      return { n: i + 1, time: closedAt(t), r: r.rMultiple!, cum, id: t.id };
    });
}

export type RBucket = { key: string; trades: number; wins: number; winRate: number | null; avgR: number | null; totalR: number };

/** Measured trades grouped by a key. Known keys come first in `order`, the rest alphabetically. */
export function rBreakdown(rows: StatRow[], key: (row: StatRow) => string, order: string[] = []): RBucket[] {
  const groups = new Map<string, number[]>();
  for (const row of measured(rows)) {
    const k = key(row);
    groups.set(k, [...(groups.get(k) ?? []), row.r.rMultiple!]);
  }
  const rank = (k: string) => (order.includes(k) ? order.indexOf(k) : order.length);
  return [...groups.entries()]
    .sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b))
    .map(([k, rs]) => {
      const wins = rs.filter((x) => x > 0).length;
      const total = rs.reduce((a, b) => a + b, 0);
      return { key: k, trades: rs.length, wins, winRate: wins / rs.length, avgR: r2(total / rs.length), totalR: r2(total) };
    });
}

/** Was the trade taken with the higher-timeframe bias, against it, or with none set? */
export function biasFit(t: { direction: "long" | "short"; htf_bias: string | null }) {
  if (!t.htf_bias) return "No bias set";
  if (t.htf_bias === "neutral") return "Neutral bias";
  return (t.htf_bias === "bullish") === (t.direction === "long") ? "With bias" : "Against bias";
}
export const BIAS_ORDER = ["With bias", "Against bias", "Neutral bias", "No bias set"];

/** Did the setup meet every checklist rule? Uses the answers saved on the trade. */
export function rulesFit(checklist: Record<string, boolean>) {
  const answers = Object.values(checklist ?? {});
  if (!answers.length) return "Checklist not filled";
  return answers.every(Boolean) ? "All rules met" : "Some rules missing";
}
export const RULES_ORDER = ["All rules met", "Some rules missing", "Checklist not filled"];

export const fmtR = (v: number | null, digits = 2) => (v == null ? "—" : `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(digits)}R`);

export type Verdict = { tone: "early" | "edge" | "negative" | "unclear"; text: string };

/**
 * A plain reading of the numbers that refuses to call an edge on a small sample.
 * 30 trades is the working minimum; under 20 it only says how far there is to go.
 */
export function verdict(s: RSummary): Verdict {
  if (s.trades < 20) {
    return { tone: "early", text: `${s.trades} measured trade${s.trades === 1 ? "" : "s"} so far. Keep replaying: aim for at least 30 before trusting any number here.` };
  }
  const [lo, hi] = s.avgRange!;
  const small = s.trades < 30 ? " The sample is still small, so keep going." : "";
  if (lo > 0) return { tone: "edge", text: `Positive so far: even the low end of the likely range is ${fmtR(lo)} per trade.${small}` };
  if (hi < 0) return { tone: "negative", text: `Losing so far: even the high end of the likely range is ${fmtR(hi)} per trade.${small}` };
  return { tone: "unclear", text: `Not yet distinguishable from breakeven. The true average is likely between ${fmtR(lo)} and ${fmtR(hi)} per trade; more trades will narrow it.` };
}

/** Is `ymd` a real calendar date in YYYY-MM-DD form? */
export const isDate = (ymd: string) => /^\d{4}-\d{2}-\d{2}$/.test(ymd) && !Number.isNaN(new Date(ymd + "T00:00:00Z").getTime()) && new Date(ymd + "T00:00:00Z").toISOString().startsWith(ymd);

export type BarSetRow = {
  id: string;
  instrument: "MES" | "MNQ";
  label: string;
  first_bar: string;
  last_bar: string;
  bar_count: number;
  storage_path: string;
  created_at: string;
};

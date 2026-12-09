import type { TradeResult } from "./pnl";
import { closedAt, type TradeRow } from "./trades";

export type StatRow = { t: TradeRow; r: TradeResult };

export const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** Local calendar day, weekday (Mon = 0) and minutes after midnight of an instant. */
export function localParts(iso: string, timeZone: string) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(new Date(iso)).map((x) => [x.type, x.value]),
  );
  return { ymd: `${p.year}-${p.month}-${p.day}`, weekday: WEEKDAYS.indexOf(p.weekday), minutes: Number(p.hour) * 60 + Number(p.minute) };
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export type Summary = {
  trades: number;
  wins: number;
  winRate: number | null;
  net: number;
  grossWin: number;
  grossLoss: number;
  profitFactor: number | null;
  avgWin: number | null;
  avgLoss: number | null;
  avgR: number | null;
  expectancy: number | null;
  maxDrawdown: number;
};

/** Headline numbers over closed trades. A win is a trade that made money after fees. */
export function summarize(rows: StatRow[]): Summary {
  const closed = rows.filter(({ r }) => r.status === "closed");
  const wins = closed.filter(({ r }) => r.netPnl > 0);
  const losses = closed.filter(({ r }) => r.netPnl <= 0);
  const grossWin = round2(wins.reduce((s, { r }) => s + r.netPnl, 0));
  const grossLoss = round2(losses.reduce((s, { r }) => s + r.netPnl, 0));
  const net = round2(grossWin + grossLoss);
  const rs = closed.map(({ r }) => r.rMultiple).filter((x): x is number => x != null);
  return {
    trades: closed.length,
    wins: wins.length,
    winRate: closed.length ? wins.length / closed.length : null,
    net,
    grossWin,
    grossLoss,
    profitFactor: grossLoss < 0 ? Math.round((grossWin / -grossLoss) * 100) / 100 : null,
    avgWin: wins.length ? round2(grossWin / wins.length) : null,
    avgLoss: losses.length ? round2(grossLoss / losses.length) : null,
    avgR: rs.length ? Math.round((rs.reduce((a, b) => a + b, 0) / rs.length) * 100) / 100 : null,
    expectancy: closed.length ? round2(net / closed.length) : null,
    maxDrawdown: maxDrawdown(equityCurve(rows).map((p) => p.cum)),
  };
}

export type EquityPoint = { n: number; time: string; pnl: number; cum: number; id: string };

/** Running total of closed trades, in the order their results were booked. */
export function equityCurve(rows: StatRow[]): EquityPoint[] {
  const closed = rows.filter(({ r }) => r.status === "closed").sort((a, b) => closedAt(a.t).localeCompare(closedAt(b.t)));
  let cum = 0;
  return closed.map(({ t, r }, i) => {
    cum = round2(cum + r.netPnl);
    return { n: i + 1, time: closedAt(t), pnl: r.netPnl, cum, id: t.id };
  });
}

/** Largest fall from a running peak (starting from zero), as a positive dollar amount. */
export function maxDrawdown(cums: number[]): number {
  let peak = 0;
  let dd = 0;
  for (const c of cums) {
    peak = Math.max(peak, c);
    dd = Math.max(dd, peak - c);
  }
  return round2(dd);
}

export type Bucket = { key: string; trades: number; wins: number; net: number; avgR: number | null; winRate: number | null };

function bucketOf(key: string, rows: StatRow[]): Bucket {
  const rs = rows.map(({ r }) => r.rMultiple).filter((x): x is number => x != null);
  const wins = rows.filter(({ r }) => r.netPnl > 0).length;
  return {
    key,
    trades: rows.length,
    wins,
    net: round2(rows.reduce((s, { r }) => s + r.netPnl, 0)),
    avgR: rs.length ? Math.round((rs.reduce((a, b) => a + b, 0) / rs.length) * 100) / 100 : null,
    winRate: rows.length ? wins / rows.length : null,
  };
}

/**
 * Closed trades grouped by one or more keys per trade (a trade with two mistakes counts in both).
 * Known keys come first in `order`; anything else follows alphabetically.
 */
export function breakdown(rows: StatRow[], keys: (row: StatRow) => string[], order: string[] = []): Bucket[] {
  const groups = new Map<string, StatRow[]>();
  for (const row of rows.filter(({ r }) => r.status === "closed")) {
    for (const k of keys(row)) groups.set(k, [...(groups.get(k) ?? []), row]);
  }
  const rank = (k: string) => (order.includes(k) ? order.indexOf(k) : order.length);
  return [...groups.entries()]
    .sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b))
    .map(([k, rs]) => bucketOf(k, rs));
}

export type Heat = { rows: string[]; cols: string[]; cells: Record<string, Bucket> };

/**
 * Two-way grid of closed trades. Rows and columns with no trades are left out, unless
 * `continuousCols` is set (for a time axis, where a gap should show as a gap).
 */
export function heatmap(
  rows: StatRow[],
  rowKey: (row: StatRow) => string,
  colKey: (row: StatRow) => string,
  rowOrder: string[],
  colOrder: string[],
  continuousCols = false,
): Heat {
  const groups = new Map<string, StatRow[]>();
  const seenR = new Set<string>();
  const seenC = new Set<string>();
  for (const row of rows.filter(({ r }) => r.status === "closed")) {
    const rk = rowKey(row);
    const ck = colKey(row);
    seenR.add(rk);
    seenC.add(ck);
    const k = `${rk}|${ck}`;
    groups.set(k, [...(groups.get(k) ?? []), row]);
  }
  const ordered = (order: string[], seen: Set<string>) =>
    [...order.filter((k) => seen.has(k)), ...[...seen].filter((k) => !order.includes(k)).sort()];
  return {
    rows: ordered(rowOrder, seenR),
    cols: continuousCols ? colOrder : ordered(colOrder, seenC),
    cells: Object.fromEntries([...groups.entries()].map(([k, rs]) => [k, bucketOf(k, rs)])),
  };
}

/**
 * Time-of-day columns for the weekday heat map: 30-minute slots, or hourly ones when
 * trades are spread over more than 12 hours. Returns a key function and the ordered keys.
 */
export function timeSlots(minutesList: number[]) {
  if (!minutesList.length) return { size: 30, keyOf: () => "", order: [] as string[] };
  const lo = Math.min(...minutesList);
  const hi = Math.max(...minutesList);
  const size = hi - lo > 12 * 60 ? 60 : 30;
  const label = (m: number) => {
    const h = Math.floor(m / 60);
    const mm = String(m % 60).padStart(2, "0");
    return `${((h + 11) % 12) + 1}:${mm}${h < 12 ? "a" : "p"}`;
  };
  const start = Math.floor(lo / size) * size;
  const order: string[] = [];
  for (let m = start; m <= hi; m += size) order.push(label(m));
  return { size, keyOf: (minutes: number) => label(Math.floor(minutes / size) * size), order };
}

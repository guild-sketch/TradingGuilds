// NinjaTrader 8 "Trades" grid CSV → journal trades.
// Header names vary a little between NT8 builds, so columns are matched by alias.
import { parseCsv } from "./csv";
import { computeTrade, MAX_EXITS, type Instrument } from "./pnl";

const COLS = {
  instrument: ["instrument"],
  account: ["account"],
  position: ["market pos.", "market pos", "market position", "position"],
  qty: ["qty", "quantity"],
  entryPrice: ["entry price"],
  exitPrice: ["exit price"],
  entryTime: ["entry time"],
  exitTime: ["exit time"],
  profit: ["profit"],
  commission: ["commission"],
} as const;
type Col = keyof typeof COLS;
const REQUIRED: Col[] = ["instrument", "position", "qty", "entryPrice", "exitPrice", "entryTime"];

export interface ImportedTrade {
  external_key: string;
  instrument: Instrument;
  direction: "long" | "short";
  contracts: number;
  entry_time: string;
  entry_price: number;
  fees: number;
  exits: { exit_time: string | null; exit_price: number; contracts: number }[];
  ntProfit: number | null; // NinjaTrader's own profit figure, for cross-checking
  account: string | null;
}

export interface ImportResult {
  trades: ImportedTrade[];
  skipped: { line: number; reason: string }[];
  warnings: string[];
}

/** Parse "$1,234.50", "(12.50)", "-$12.50", "12.5" → number. */
export function parseMoney(v: string | undefined): number | null {
  if (v == null) return null;
  let s = v.trim();
  if (!s) return null;
  let neg = false;
  if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
  if (s.startsWith("-")) { neg = !neg; s = s.slice(1); }
  s = s.replace(/[$€£,\s]/g, "");
  const n = Number(s);
  return Number.isFinite(n) ? (neg ? -n : n) : null;
}

/** Offset (ms) of a time zone from UTC at a given instant. */
function tzOffsetMs(utcMs: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).formatToParts(new Date(utcMs));
  const g = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  return Date.UTC(g("year"), g("month") - 1, g("day"), g("hour"), g("minute"), g("second")) - utcMs;
}

/** Parse an NT8 timestamp shown in `timeZone` into an ISO UTC string. */
export function parseNtTime(v: string | undefined, timeZone: string): string | null {
  if (!v) return null;
  const s = v.trim();
  let y: number, mo: number, d: number, h: number, mi: number, sec: number;
  let m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?$/i);
  if (m) {
    [mo, d, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
    [h, mi, sec] = [Number(m[4]), Number(m[5]), Number(m[6] ?? 0)];
    const ap = m[7]?.toUpperCase();
    if (ap === "PM" && h < 12) h += 12;
    if (ap === "AM" && h === 12) h = 0;
  } else if ((m = s.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/))) {
    [y, mo, d, h, mi, sec] = [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6] ?? 0)];
  } else return null;
  const wall = Date.UTC(y, mo - 1, d, h, mi, sec);
  let utc = wall - tzOffsetMs(wall, timeZone);
  utc = wall - tzOffsetMs(utc, timeZone); // second pass settles DST boundaries
  return new Date(utc).toISOString();
}

export function toInstrument(v: string | undefined): Instrument | null {
  const root = (v ?? "").trim().toUpperCase().split(/[\s.]/)[0];
  return root === "MES" || root === "MNQ" ? root : null;
}

export function parseNinjaTraderCsv(text: string, timeZone: string): ImportResult {
  const rows = parseCsv(text);
  const result: ImportResult = { trades: [], skipped: [], warnings: [] };
  if (rows.length < 2) {
    result.warnings.push("The file has no trade rows.");
    return result;
  }
  const header = rows[0].map((h) => h.trim().toLowerCase());
  const idx = {} as Record<Col, number>;
  for (const k of Object.keys(COLS) as Col[]) idx[k] = header.findIndex((h) => (COLS[k] as readonly string[]).includes(h));
  const missing = REQUIRED.filter((k) => idx[k] < 0);
  if (missing.length) {
    result.warnings.push(
      `This doesn't look like a NinjaTrader Trades export. Missing columns: ${missing.map((k) => COLS[k][0]).join(", ")}.`,
    );
    return result;
  }
  const get = (r: string[], k: Col) => (idx[k] >= 0 ? r[idx[k]] : undefined);

  type Row = {
    line: number; account: string | null; instrument: Instrument; direction: "long" | "short"; qty: number;
    entryPrice: number; exitPrice: number; entryTime: string; exitTime: string | null; profit: number | null; commission: number;
  };
  const good: Row[] = [];
  rows.slice(1).forEach((r, i) => {
    const line = i + 2;
    const instrument = toInstrument(get(r, "instrument"));
    if (!instrument) return result.skipped.push({ line, reason: `Instrument "${get(r, "instrument")}" is not MES or MNQ.` });
    const pos = (get(r, "position") ?? "").trim().toLowerCase();
    const direction = pos.startsWith("long") ? "long" : pos.startsWith("short") ? "short" : null;
    const qty = Number(get(r, "qty"));
    const entryPrice = parseMoney(get(r, "entryPrice"));
    const exitPrice = parseMoney(get(r, "exitPrice"));
    const entryTime = parseNtTime(get(r, "entryTime"), timeZone);
    if (!direction || !Number.isInteger(qty) || qty < 1 || entryPrice == null || exitPrice == null || !entryTime)
      return result.skipped.push({ line, reason: "Could not read position, quantity, prices or entry time." });
    good.push({
      line, account: get(r, "account")?.trim() || null, instrument, direction, qty, entryPrice, exitPrice, entryTime,
      exitTime: parseNtTime(get(r, "exitTime"), timeZone), profit: parseMoney(get(r, "profit")), commission: Math.abs(parseMoney(get(r, "commission")) ?? 0),
    });
  });

  // Rows sharing one entry (same account, contract, side, time and price) are one position
  // scaled out in pieces: fold them into a single trade with up to 3 exits.
  const groups = new Map<string, Row[]>();
  for (const r of good) {
    const k = [r.account, r.instrument, r.direction, r.entryTime, r.entryPrice].join("|");
    groups.set(k, [...(groups.get(k) ?? []), r]);
  }
  for (const [k, g] of groups) {
    for (let start = 0; start < g.length; start += MAX_EXITS) {
      const chunk = g.slice(start, start + MAX_EXITS);
      const exits = chunk.map((r) => ({ exit_time: r.exitTime, exit_price: r.exitPrice, contracts: r.qty }));
      const profits = chunk.map((r) => r.profit);
      result.trades.push({
        external_key: `nt:${k}|${start}|${exits.map((e) => `${e.exit_price}x${e.contracts}@${e.exit_time}`).join(",")}`,
        instrument: chunk[0].instrument,
        direction: chunk[0].direction,
        contracts: chunk.reduce((s, r) => s + r.qty, 0),
        entry_time: chunk[0].entryTime,
        entry_price: chunk[0].entryPrice,
        fees: Math.round(chunk.reduce((s, r) => s + r.commission, 0) * 100) / 100,
        exits,
        ntProfit: profits.every((p) => p != null) ? Math.round(profits.reduce((s, p) => s + p!, 0) * 100) / 100 : null,
        account: chunk[0].account,
      });
    }
  }
  result.trades.sort((a, b) => a.entry_time.localeCompare(b.entry_time));

  // Cross-check our arithmetic against NinjaTrader's own profit column.
  const mismatches = result.trades.filter((t) => {
    if (t.ntProfit == null) return false;
    const r = computeTrade(
      { instrument: t.instrument, direction: t.direction, contracts: t.contracts, entryPrice: t.entry_price, fees: t.fees },
      t.exits.map((e) => ({ price: e.exit_price, contracts: e.contracts })),
    );
    return Math.abs(r.grossPnl - t.ntProfit) > 0.01 && Math.abs(r.netPnl - t.ntProfit) > 0.01;
  });
  if (mismatches.length)
    result.warnings.push(`${mismatches.length} trade(s) don't match NinjaTrader's Profit column. Check those before importing.`);
  return result;
}

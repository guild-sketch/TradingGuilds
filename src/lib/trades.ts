import { computeTrade, INSTRUMENTS, MAX_EXITS, validateTrade, type Direction, type Instrument } from "./pnl";

// Shape the trade form sends to the server (JSON in a single form field).
export interface TradePayload {
  account_id: string | null;
  instrument: Instrument;
  direction: Direction;
  contracts: number;
  entry_time: string; // ISO
  entry_price: number;
  stop_price: number | null;
  target_price: number | null;
  fees: number;
  htf_bias: "bullish" | "bearish" | "neutral" | null;
  timeframe_pair: string | null;
  session: string | null;
  entry_candle: "C3" | "C4" | "other" | null;
  checklist: Record<string, boolean>;
  followed_plan: boolean | null;
  emotions: string[];
  mistakes: string[];
  notes: string | null;
  is_backtest: boolean;
  exits: { exit_time: string | null; exit_price: number; contracts: number }[];
}

export interface TradeRow extends Omit<TradePayload, "exits"> {
  id: string;
  /** Set when the trade belongs to a backtest session (phase 4). */
  backtest_session_id?: string | null;
  trade_exits: { id: string; exit_time: string | null; exit_price: number; contracts: number }[];
}

export const TIMEFRAME_PAIRS = ["Daily → 1H", "4H → 15m", "1H → 5m", "15m → 1m"];
export const SESSIONS = ["Asia", "London", "NY AM", "NY Lunch", "NY PM"];
export const EMOTIONS = ["Calm", "Confident", "Anxious", "FOMO", "Revenge", "Bored", "Tired"];
export const MISTAKES = ["Early entry", "Late entry", "Moved stop", "Cut winner early", "Oversized", "No setup", "Ignored bias"];

const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const str = (v: unknown, max = 2000): string | null => {
  if (typeof v !== "string") return null;
  const s = v.trim().slice(0, max);
  return s === "" ? null : s;
};
const strList = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").map((x) => x.slice(0, 60)).slice(0, 20) : [];
const oneOf = <T extends string>(v: unknown, allowed: readonly T[]): T | null =>
  allowed.includes(v as T) ? (v as T) : null;
const iso = (v: unknown): string | null => {
  if (typeof v !== "string" || v === "") return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
};

/** Parse and validate untrusted form JSON. Returns the clean payload or a list of errors. */
export function parseTradePayload(raw: unknown): { ok: true; data: TradePayload } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  const r = (raw ?? {}) as Record<string, unknown>;

  const instrument = oneOf(r.instrument, Object.keys(INSTRUMENTS) as Instrument[]);
  const direction = oneOf(r.direction, ["long", "short"] as const);
  const contracts = num(r.contracts);
  const entry_price = num(r.entry_price);
  const entry_time = iso(r.entry_time);
  if (!instrument) errors.push("Pick MES or MNQ.");
  if (!direction) errors.push("Pick long or short.");
  if (contracts === null) errors.push("Enter the number of contracts.");
  if (entry_price === null) errors.push("Enter the entry price.");
  if (!entry_time) errors.push("Enter the entry date and time.");

  const rawExits = Array.isArray(r.exits) ? r.exits : [];
  const exits = rawExits
    .map((e) => e as Record<string, unknown>)
    .filter((e) => num(e.exit_price) !== null || num(e.contracts) !== null)
    .map((e) => ({ exit_time: iso(e.exit_time), exit_price: num(e.exit_price) ?? NaN, contracts: num(e.contracts) ?? NaN }));
  if (exits.length > MAX_EXITS) errors.push(`At most ${MAX_EXITS} exits per trade.`);
  if (exits.some((e) => Number.isNaN(e.exit_price) || Number.isNaN(e.contracts)))
    errors.push("Each exit needs both a price and a number of contracts.");

  const checklist: Record<string, boolean> = {};
  if (r.checklist && typeof r.checklist === "object") {
    for (const [k, v] of Object.entries(r.checklist as Record<string, unknown>)) {
      if (/^[0-9a-f-]{36}$/i.test(k)) checklist[k] = v === true;
    }
  }

  if (errors.length) return { ok: false, errors };

  const data: TradePayload = {
    account_id: str(r.account_id, 36),
    instrument: instrument!,
    direction: direction!,
    contracts: contracts!,
    entry_time: entry_time!,
    entry_price: entry_price!,
    stop_price: num(r.stop_price),
    target_price: num(r.target_price),
    fees: num(r.fees) ?? 0,
    htf_bias: oneOf(r.htf_bias, ["bullish", "bearish", "neutral"] as const),
    timeframe_pair: str(r.timeframe_pair, 40),
    session: str(r.session, 40),
    entry_candle: oneOf(r.entry_candle, ["C3", "C4", "other"] as const),
    checklist,
    followed_plan: typeof r.followed_plan === "boolean" ? r.followed_plan : null,
    emotions: strList(r.emotions),
    mistakes: strList(r.mistakes),
    notes: str(r.notes, 10000),
    is_backtest: r.is_backtest === true,
    exits,
  };

  const tradeErrors = validateTrade(
    { instrument: data.instrument, direction: data.direction, contracts: data.contracts, entryPrice: data.entry_price, stopPrice: data.stop_price },
    data.exits.map((e) => ({ price: e.exit_price, contracts: e.contracts })),
  );
  if (data.fees < 0) tradeErrors.push("Fees cannot be negative.");
  return tradeErrors.length ? { ok: false, errors: tradeErrors } : { ok: true, data };
}

export function resultFor(t: Pick<TradeRow, "instrument" | "direction" | "contracts" | "entry_price" | "stop_price" | "fees" | "trade_exits">) {
  return computeTrade(
    { instrument: t.instrument, direction: t.direction, contracts: t.contracts, entryPrice: Number(t.entry_price), stopPrice: t.stop_price == null ? null : Number(t.stop_price), fees: Number(t.fees) },
    t.trade_exits.map((e) => ({ price: Number(e.exit_price), contracts: e.contracts })),
  );
}

/** When a trade's result was booked: its last exit time, or its entry time when exits have none. */
export const closedAt = (t: { entry_time: string; trade_exits: { exit_time: string | null }[] }) =>
  t.trade_exits.reduce((m, e) => (e.exit_time && e.exit_time > m ? e.exit_time : m), t.entry_time);

export const money = (n: number) =>
  (n < 0 ? "-$" : "$") + Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

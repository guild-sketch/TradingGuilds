// Prop-firm rules: where an account stands against its max loss, profit target and consistency
// rule, and how many contracts a trade can carry. Pure functions, no I/O, fully tested.

import { nyOffset } from "./bars";
import { INSTRUMENTS, type Instrument } from "./pnl";
import type { TradeRow } from "./trades";

export type Phase = "personal" | "challenge" | "funded";
export type DrawdownType = "trailing_intraday" | "trailing_eod" | "static";

export const PHASES: { value: Phase; label: string }[] = [
  { value: "personal", label: "Personal" },
  { value: "challenge", label: "Challenge" },
  { value: "funded", label: "Funded" },
];

export const DRAWDOWN_TYPES: { value: DrawdownType; label: string; help: string }[] = [
  { value: "trailing_intraday", label: "Trailing, intraday", help: "Follows your highest balance during the day, open profit included." },
  { value: "trailing_eod", label: "Trailing, end of day", help: "Moves up only with your balance at each day's close." },
  { value: "static", label: "Static", help: "Fixed below the starting balance. It never moves." },
];

export type AccountRules = {
  phase: Phase;
  starting_balance: number | null;
  profit_target: number | null;
  /** Dollars the account may lose before it fails. */
  max_loss: number | null;
  drawdown_type: DrawdownType | null;
  /** The trailing level stops once it reaches the starting balance. */
  drawdown_locks: boolean;
  daily_loss_limit: number | null;
  /** Best day as a share of total profit, at most this percent. */
  consistency_pct: number | null;
  /** Micro contracts open at once. */
  max_contracts: number | null;
  /** Latest time a position may be open each day, Chicago time, "HH:MM". */
  close_by: string | null;
  /** Round-trip commission and fees per micro contract. */
  fee_per_contract: number | null;
  payout_days: number | null;
  payout_day_min: number | null;
  payout_buffer: number | null;
  payout_max: number | null;
};

export type AccountRow = AccountRules & {
  id: string;
  name: string;
  firm: string | null;
  platform: string | null;
  rules_source: string | null;
  rules_checked_on: string | null;
  created_at: string;
};

const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/** Database row → AccountRow, with numerics as numbers and "15:55:00" as "15:55". */
export function normalizeAccount(raw: Record<string, unknown>): AccountRow {
  const phase = PHASES.some((p) => p.value === raw.phase) ? (raw.phase as Phase) : "personal";
  const dd = DRAWDOWN_TYPES.some((d) => d.value === raw.drawdown_type) ? (raw.drawdown_type as DrawdownType) : null;
  const closeBy = typeof raw.close_by === "string" && /^\d{2}:\d{2}/.test(raw.close_by) ? raw.close_by.slice(0, 5) : null;
  return {
    id: String(raw.id),
    name: String(raw.name ?? ""),
    firm: (raw.firm as string | null) ?? null,
    platform: (raw.platform as string | null) ?? null,
    rules_source: (raw.rules_source as string | null) ?? null,
    rules_checked_on: (raw.rules_checked_on as string | null) ?? null,
    created_at: String(raw.created_at ?? ""),
    phase,
    starting_balance: num(raw.starting_balance),
    profit_target: num(raw.profit_target),
    max_loss: num(raw.max_loss),
    drawdown_type: dd,
    drawdown_locks: raw.drawdown_locks === true,
    daily_loss_limit: num(raw.daily_loss_limit),
    consistency_pct: num(raw.consistency_pct),
    max_contracts: num(raw.max_contracts),
    close_by: closeBy,
    fee_per_contract: num(raw.fee_per_contract),
    payout_days: num(raw.payout_days),
    payout_day_min: num(raw.payout_day_min),
    payout_buffer: num(raw.payout_buffer),
    payout_max: num(raw.payout_max),
  };
}

// ---- Presets ----

export type Preset = {
  key: string;
  label: string;
  firm: string;
  platform: string;
  rules: AccountRules;
  source: string;
  checkedOn: string;
};

const ARCTIC_SOURCE = "https://arctic-funding.com/rules?market=Futures";
const ARCTIC_MICROS: Record<number, number> = { 25000: 30, 50000: 30, 100000: 60, 150000: 90 };

/**
 * Arctic Funding's Futures One Step challenge, as their rules page read on Dec 11, 2026.
 * Firms change rules; each account shows the date its rules were checked.
 */
export const PRESETS: Preset[] = [25000, 50000, 100000, 150000].map((size) => ({
  key: `arctic-one-step-${size / 1000}k`,
  label: `Arctic Funding · Futures One Step ${size / 1000}K`,
  firm: "Arctic Funding",
  platform: "Rithmic",
  source: ARCTIC_SOURCE,
  checkedOn: "2026-12-11",
  rules: {
    phase: "challenge",
    starting_balance: size,
    profit_target: size * 0.06,
    max_loss: size * 0.03,
    drawdown_type: "trailing_intraday",
    drawdown_locks: true,
    daily_loss_limit: null,
    consistency_pct: 40,
    max_contracts: ARCTIC_MICROS[size],
    close_by: "15:55",
    fee_per_contract: null,
    payout_days: 5,
    payout_day_min: 200,
    payout_buffer: size * 0.03,
    payout_max: size * 0.05,
  },
}));

/** What to double-check with the firm before relying on a preset. */
export const PRESET_NOTES = [
  "The 6% profit target comes from their home page. The rules page doesn't list a target for One Step.",
  "Their rules page says overnight holding is allowed, and also that positions must be closed by 3:55 PM CT each day. The preset uses the stricter 3:55 PM close until their support confirms which applies.",
  "Max loss trails your highest intraday equity, open profit included, and stops trailing once it reaches the starting balance.",
  "Payouts: 5 profitable days of at least $200, a 3% buffer left in the account, and at most 5% of the account per request.",
];

// ---- Time ----

const ymd = (secs: number) => new Date(secs * 1000).toISOString().slice(0, 10);
const addDays = (day: string, n: number) => ymd(Date.parse(day + "T00:00:00Z") / 1000 + n * 86400);
/** Chicago's offset from UTC in minutes. Chicago is always one hour behind New York. */
const ctOffset = (t: number) => nyOffset(t) - 60;

/**
 * The CME trading day an instant belongs to. The session opens at 5 PM Chicago, so a trade at
 * 7 PM Sunday counts toward Monday, as prop firms count it.
 */
export function tradingDay(iso: string): string {
  const t = Math.floor(Date.parse(iso) / 1000);
  return ymd(t + (ctOffset(t) + 7 * 60) * 60);
}

/** Chicago wall-clock date and minutes after midnight for an instant in seconds. */
function chicago(t: number) {
  const local = t + ctOffset(t) * 60;
  return { day: ymd(local), minutes: Math.floor((local % 86400) / 60) };
}

/** The UTC instant (seconds) of a Chicago wall-clock time on a date. */
function chicagoInstant(day: string, hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  const wall = Date.parse(day + "T00:00:00Z") / 1000 + h * 3600 + m * 60;
  return wall - ctOffset(wall) * 60;
}

const SESSION_OPEN = 17 * 60; // 5 PM Chicago

/**
 * Whether a position held from `entry` to `exit` (ISO; null while open, checked at `now`) was open
 * at or after the daily close-by time, Chicago. Returns the close it ran past, or null.
 */
export function heldPastClose(entry: string, exit: string | null, closeBy: string, now: string): number | null {
  const t = Math.floor(Date.parse(entry) / 1000);
  const end = Math.floor(Date.parse(exit ?? now) / 1000);
  const [h, m] = closeBy.split(":").map(Number);
  const cb = h * 60 + m;
  const c = chicago(t);
  // Entered between the close-by time and the next session's open.
  if (c.minutes >= cb && c.minutes < SESSION_OPEN) return chicagoInstant(c.day, closeBy);
  let close = chicagoInstant(c.day, closeBy);
  if (close <= t) close = chicagoInstant(addDays(c.day, 1), closeBy);
  return end > close ? close : null;
}

// ---- Ledger: realised P&L, one event per exit ----

export type LedgerEvent = { time: string; day: string; tradeId: string; pnl: number };

/**
 * Every exit as a realised P&L event in time order. Fees are shared across a trade's exits by
 * contract count. An exit without a time is booked at the trade's entry.
 */
export function ledger(trades: TradeRow[]): LedgerEvent[] {
  const events: LedgerEvent[] = [];
  for (const t of trades) {
    const pv = INSTRUMENTS[t.instrument].pointValue;
    const sign = t.direction === "long" ? 1 : -1;
    const entry = Number(t.entry_price);
    const fees = Number(t.fees) || 0;
    for (const e of t.trade_exits) {
      const time = e.exit_time ?? t.entry_time;
      const pnl = sign * (Number(e.exit_price) - entry) * e.contracts * pv - (fees * e.contracts) / t.contracts;
      events.push({ time, day: tradingDay(time), tradeId: t.id, pnl });
    }
  }
  return events.sort((a, b) => a.time.localeCompare(b.time) || a.tradeId.localeCompare(b.tradeId));
}

// ---- Account status ----

const r2 = (n: number) => Math.round(n * 100) / 100;

export type RuleFlag = {
  rule: "max_loss" | "daily_loss" | "contracts" | "close_by" | "open_trade";
  kind: "break" | "warn";
  text: string;
  tradeId?: string;
  time?: string;
};

export type DayRow = { day: string; pnl: number; exits: number };
export type BalancePoint = { time: string; balance: number; level: number | null; tradeId: string | null };

export type AccountStatus = {
  start: number;
  balance: number;
  profit: number;
  /** The max-loss level now: the account fails at or below it. Null when no max loss is set. */
  level: number | null;
  /** Balance minus level. For an intraday trailing max loss this is the most it can be. */
  room: number | null;
  /** True when the real level may sit higher than shown, because open profit isn't logged. */
  levelIsFloor: boolean;
  locked: boolean;
  failed: BalancePoint | null;
  days: DayRow[];
  bestDay: DayRow | null;
  consistency: { pct: number; share: number | null; ok: boolean; needed: number } | null;
  target: { amount: number; progress: number; remaining: number; effective: number } | null;
  today: { day: string; pnl: number; dailyRoom: number | null };
  payout: { qualifying: number; need: number; dayMin: number; available: number } | null;
  passed: boolean;
  points: BalancePoint[];
  flags: RuleFlag[];
};

/**
 * Replays an account's live trades against its rules. Needs a starting balance; returns null
 * without one. `now` decides "today" and which open trades have run past the close.
 */
export function accountStatus(rules: AccountRules, trades: TradeRow[], now: string): AccountStatus | null {
  const start = rules.starting_balance;
  if (start == null) return null;
  const events = ledger(trades);
  const ml = rules.max_loss;
  const type: DrawdownType | null = ml == null ? null : rules.drawdown_type ?? "static";
  const levelFor = (peak: number): number | null => {
    if (ml == null) return null;
    if (type === "static") return start - ml;
    const lvl = peak - ml;
    return rules.drawdown_locks ? Math.min(lvl, start) : lvl;
  };

  const flags: RuleFlag[] = [];
  const points: BalancePoint[] = [{ time: "", balance: start, level: levelFor(start), tradeId: null }];
  let balance = start;
  let peak = start; // intraday trailing: highest balance so far; end-of-day: highest daily close
  let failed: BalancePoint | null = null;
  const days = new Map<string, DayRow>();
  const dayLow = new Map<string, number>();
  const dailyFlagged = new Set<string>();
  let lastDay: string | null = null;

  for (const e of events) {
    if (type === "trailing_eod" && lastDay && e.day !== lastDay) peak = Math.max(peak, balance);
    lastDay = e.day;
    balance += e.pnl;
    if (type !== "trailing_eod") peak = Math.max(peak, balance);
    const level = levelFor(peak);
    const point = { time: e.time, balance: r2(balance), level: level == null ? null : r2(level), tradeId: e.tradeId };
    points.push(point);
    if (!failed && level != null && balance <= level + 1e-9) {
      failed = point;
      flags.push({ rule: "max_loss", kind: "break", tradeId: e.tradeId, time: e.time, text: `Balance fell to ${usd(balance)}, at or below the max-loss level of ${usd(level)}. The account would have failed here.` });
    }
    const d = days.get(e.day) ?? { day: e.day, pnl: 0, exits: 0 };
    d.pnl += e.pnl;
    d.exits += 1;
    days.set(e.day, d);
    dayLow.set(e.day, Math.min(dayLow.get(e.day) ?? 0, d.pnl));
    if (rules.daily_loss_limit != null && d.pnl <= -rules.daily_loss_limit + 1e-9 && !dailyFlagged.has(e.day)) {
      dailyFlagged.add(e.day);
      flags.push({ rule: "daily_loss", kind: "break", tradeId: e.tradeId, time: e.time, text: `Down ${usd(-d.pnl)} on the day, at or past the ${usd(rules.daily_loss_limit)} daily loss limit.` });
    }
  }

  const todayKey = tradingDay(now);
  if (type === "trailing_eod" && lastDay && lastDay < todayKey) peak = Math.max(peak, balance);
  const level = levelFor(peak);
  // Once a trailing level reaches the starting balance and stops there, it can't rise any more.
  const locked = level != null && type !== "static" && rules.drawdown_locks && level >= start - 1e-9;
  const dayRows = [...days.values()].map((d) => ({ ...d, pnl: r2(d.pnl) })).sort((a, b) => a.day.localeCompare(b.day));
  const profit = r2(balance - start);

  // Consistency: best day as a share of total profit.
  const best = dayRows.reduce<DayRow | null>((b, d) => (d.pnl > 0 && (!b || d.pnl > b.pnl) ? d : b), null);
  let consistency: AccountStatus["consistency"] = null;
  if (rules.consistency_pct != null) {
    const pct = rules.consistency_pct / 100;
    if (!best) consistency = { pct: rules.consistency_pct, share: null, ok: true, needed: 0 };
    else {
      const share = profit > 0 ? best.pnl / profit : null;
      const needed = Math.max(0, r2(best.pnl / pct - profit));
      consistency = { pct: rules.consistency_pct, share, ok: profit > 0 && best.pnl <= pct * profit + 1e-9, needed };
    }
  }

  let target: AccountStatus["target"] = null;
  if (rules.profit_target != null && rules.phase !== "funded") {
    const effective = Math.max(rules.profit_target, best && rules.consistency_pct ? r2(best.pnl / (rules.consistency_pct / 100)) : 0);
    target = {
      amount: rules.profit_target,
      progress: Math.max(0, Math.min(1, profit / rules.profit_target)),
      remaining: Math.max(0, r2(effective - profit)),
      effective,
    };
  }

  let payout: AccountStatus["payout"] = null;
  if (rules.phase === "funded" && rules.payout_days != null) {
    const dayMin = rules.payout_day_min ?? 0.01;
    const available = Math.max(0, Math.min(r2(profit - (rules.payout_buffer ?? 0)), rules.payout_max ?? Infinity));
    payout = { qualifying: dayRows.filter((d) => d.pnl >= dayMin).length, need: rules.payout_days, dayMin, available };
  }

  // Contracts open at once, checked at every entry.
  if (rules.max_contracts != null) {
    const max = rules.max_contracts;
    for (const a of trades) {
      const at = a.entry_time;
      const open = trades.reduce((sum, b) => {
        if (b.id === a.id) return sum + b.contracts; // full size at its own entry
        if (b.entry_time > at) return sum;
        // An exit with no time counts as closed at the trade's entry, so it never overlaps.
        const closed = b.trade_exits.reduce((s, e) => s + ((e.exit_time ?? b.entry_time) <= at ? e.contracts : 0), 0);
        return sum + Math.max(0, b.contracts - closed);
      }, 0);
      if (open > max) flags.push({ rule: "contracts", kind: "break", tradeId: a.id, time: at, text: `${open} micro contracts open at once, over the limit of ${max}.` });
    }
  }

  // Positions held past the daily close-by time.
  for (const t of trades) {
    const exited = t.trade_exits.reduce((s, e) => s + e.contracts, 0);
    const isOpen = exited < t.contracts;
    const lastExit = t.trade_exits.reduce<string | null>((m, e) => (e.exit_time && (!m || e.exit_time > m) ? e.exit_time : m), null);
    if (isOpen) {
      const past = rules.close_by ? heldPastClose(t.entry_time, null, rules.close_by, now) : null;
      flags.push({
        rule: "open_trade", kind: "warn", tradeId: t.id, time: t.entry_time,
        text: past != null
          ? `Still open in the journal past the ${fmtClock(rules.close_by!)} CT close. Log its exit, or the balance here is incomplete.`
          : "Still open in the journal. Its result isn't in the balance yet.",
      });
      continue;
    }
    if (rules.close_by && lastExit && heldPastClose(t.entry_time, lastExit, rules.close_by, now) != null)
      flags.push({ rule: "close_by", kind: "break", tradeId: t.id, time: t.entry_time, text: `Open at or after ${fmtClock(rules.close_by)} CT, the daily close-by time.` });
  }

  flags.sort((a, b) => (a.time ?? "").localeCompare(b.time ?? ""));
  const todayPnl = r2(dayRows.find((d) => d.day === todayKey)?.pnl ?? 0);

  return {
    start,
    balance: r2(balance),
    profit,
    level: level == null ? null : r2(level),
    room: level == null ? null : r2(balance - level),
    levelIsFloor: type === "trailing_intraday" && !locked,
    locked,
    failed,
    days: dayRows,
    bestDay: best,
    consistency,
    target,
    today: { day: todayKey, pnl: todayPnl, dailyRoom: rules.daily_loss_limit == null ? null : r2(rules.daily_loss_limit + todayPnl) },
    payout,
    passed: rules.phase === "challenge" && !failed && target != null && profit >= target.amount && (consistency?.ok ?? true),
    points,
    flags,
  };
}

// ---- Position size ----

export type SizeCap = { label: string; contracts?: number | null; dollars?: number | null };

export type SizeResult =
  | { ok: false; error: string }
  | {
      ok: true;
      side: "long" | "short";
      stopPoints: number;
      ticks: number;
      /** Dollars lost per contract if the stop fills, fees included. */
      perContract: number;
      contracts: number;
      risk: number;
      limitedBy: string;
      limits: { label: string; contracts: number }[];
      targets: { r: number; price: number }[];
    };

const TICK = 0.25;
const onTick = (p: number) => Math.abs(p / TICK - Math.round(p / TICK)) < 1e-9;

/**
 * Contracts a trade can carry: the risk budget divided by the dollars one contract loses at the
 * stop, then held under every cap. A dollar cap (room before a loss limit) must stay above zero
 * after a full stop-out, since reaching a firm's limit fails the account.
 */
export function sizePosition(input: {
  instrument: Instrument;
  entry: number | null;
  stop: number | null;
  budget: number | null;
  feePerContract?: number | null;
  caps?: SizeCap[];
}): SizeResult {
  const { instrument, entry, stop, budget } = input;
  if (entry == null || stop == null) return { ok: false, error: "Enter an entry and a stop price." };
  if (!onTick(entry) || !onTick(stop)) return { ok: false, error: "Prices must sit on a 0.25 tick." };
  if (entry === stop) return { ok: false, error: "The stop can't equal the entry." };
  if (budget == null || !(budget > 0)) return { ok: false, error: "Enter how much you're willing to lose on this trade." };

  const pv = INSTRUMENTS[instrument].pointValue;
  const side = stop < entry ? "long" : "short";
  const stopPoints = Math.abs(entry - stop);
  const perContract = r2(stopPoints * pv + (input.feePerContract ?? 0));

  const limits: { label: string; contracts: number }[] = [{ label: "Risk budget", contracts: Math.floor(budget / perContract + 1e-9) }];
  for (const c of input.caps ?? []) {
    if (c.contracts != null) limits.push({ label: c.label, contracts: Math.max(0, Math.floor(c.contracts)) });
    if (c.dollars != null) limits.push({ label: c.label, contracts: c.dollars <= 0 ? 0 : Math.max(0, Math.ceil(c.dollars / perContract - 1e-9) - 1) });
  }
  const binding = limits.reduce((m, l) => (l.contracts < m.contracts ? l : m));
  const dir = side === "long" ? 1 : -1;

  return {
    ok: true,
    side,
    stopPoints,
    ticks: Math.round(stopPoints / TICK),
    perContract,
    contracts: binding.contracts,
    risk: r2(binding.contracts * perContract),
    limitedBy: binding.label,
    limits,
    targets: [1, 2, 3].map((r) => ({ r, price: entry + dir * r * stopPoints })),
  };
}

// ---- Formatting ----

export const usd = (n: number) =>
  (n < 0 ? "-$" : "$") + Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** "15:55" → "3:55 PM". */
export function fmtClock(hhmm: string) {
  const [h, m] = hhmm.split(":").map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

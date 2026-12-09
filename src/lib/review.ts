import type { TradeResult } from "./pnl";
import { money, type TradeRow } from "./trades";

// ---- Dates (plain YYYY-MM-DD strings, already in the app's time zone) ----

export const isYmd = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s + "T00:00:00Z")) && new Date(s + "T00:00:00Z").toISOString().startsWith(s);
export const isYm = (s: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(s);

const utc = (ymd: string) => new Date(ymd + "T00:00:00Z");
const ymdOf = (d: Date) => d.toISOString().slice(0, 10);

export const shiftDay = (ymd: string, n: number) => {
  const d = utc(ymd);
  d.setUTCDate(d.getUTCDate() + n);
  return ymdOf(d);
};

export const shiftMonth = (ym: string, n: number) => {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return ymdOf(d).slice(0, 7);
};

export const lastDayOfMonth = (ym: string) => shiftDay(shiftMonth(ym, 1) + "-01", -1);

/** Weeks of a month, Monday first. Days outside the month are null. */
export function monthGrid(ym: string): (string | null)[][] {
  const first = ym + "-01";
  const last = lastDayOfMonth(ym);
  const lead = (utc(first).getUTCDay() + 6) % 7; // Monday = 0
  const cells: (string | null)[] = Array(lead).fill(null);
  for (let d = first; d <= last; d = shiftDay(d, 1)) cells.push(d);
  while (cells.length % 7) cells.push(null);
  const weeks: (string | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

// ---- Rule-break flags ----

export type Limits = {
  max_risk_per_trade: number | null;
  max_daily_loss: number | null;
  max_trades_per_day: number | null;
};

/** "break" = a playbook rule was broken; "warn" = worth a look, not a rule. */
export type Flag = { kind: "break" | "warn"; text: string; tradeId?: string };

export type DayTrade = {
  t: Pick<TradeRow, "id" | "entry_time" | "checklist" | "followed_plan" | "mistakes" | "emotions" | "stop_price"> & {
    trade_exits: { exit_time: string | null }[];
  };
  r: TradeResult;
};

const HOT_EMOTIONS = ["FOMO", "Revenge"];

/** Realised P&L for the day: closed trades plus the closed part of partial exits. */
export const dayNet = (trades: DayTrade[]) =>
  Math.round(trades.filter(({ r }) => r.status !== "open").reduce((s, { r }) => s + r.netPnl, 0) * 100) / 100;

/**
 * Checks one day's live trades against the playbook. `labels` maps checklist item ids to
 * their text (archived rules included), for naming unticked rules.
 */
export function dayFlags(trades: DayTrade[], limits: Limits | null, labels: Record<string, string>): Flag[] {
  const flags: Flag[] = [];
  const ordered = [...trades].sort((a, b) => a.t.entry_time.localeCompare(b.t.entry_time));
  const max = limits ?? { max_risk_per_trade: null, max_daily_loss: null, max_trades_per_day: null };

  // Day-level limits
  if (max.max_trades_per_day != null && ordered.length > max.max_trades_per_day) {
    const extra = ordered[max.max_trades_per_day];
    flags.push({ kind: "break", tradeId: extra.t.id, text: `${ordered.length} trades, over your limit of ${max.max_trades_per_day} a day.` });
  }
  if (max.max_daily_loss != null) {
    // A trade breaks the rule if the losses already booked when it was entered had hit the limit.
    // A trade counts as booked from its last exit time (or its entry time when exits have none).
    const bookedAt = (d: DayTrade) => d.t.trade_exits.reduce((m, e) => (e.exit_time && e.exit_time > m ? e.exit_time : m), d.t.entry_time);
    const after = ordered.find((d) => {
      const booked = ordered.filter((p) => p !== d && p.r.status !== "open" && p.t.entry_time <= d.t.entry_time && bookedAt(p) <= d.t.entry_time);
      return booked.reduce((sum, p) => sum + p.r.netPnl, 0) <= -max.max_daily_loss!;
    });
    if (after) flags.push({ kind: "break", tradeId: after.t.id, text: `Took a trade after reaching your ${money(max.max_daily_loss)} max daily loss.` });
    const net = dayNet(ordered);
    if (net <= -max.max_daily_loss) flags.push({ kind: "break", text: `Day closed at ${money(net)}, past your ${money(max.max_daily_loss)} max daily loss.` });
  }

  // Trade-level checks
  for (const { t, r } of ordered) {
    if (max.max_risk_per_trade != null && r.riskDollars != null && r.riskDollars > max.max_risk_per_trade)
      flags.push({ kind: "break", tradeId: t.id, text: `Risked ${money(r.riskDollars)}, over your ${money(max.max_risk_per_trade)} cap.` });
    if (t.followed_plan === false) flags.push({ kind: "break", tradeId: t.id, text: "You marked this trade as off-plan." });

    const answers = Object.entries(t.checklist ?? {});
    const unticked = answers.filter(([, v]) => !v).map(([id]) => labels[id]).filter(Boolean);
    if (answers.length === 0) flags.push({ kind: "warn", tradeId: t.id, text: "Checklist not filled in." });
    else if (unticked.length) flags.push({ kind: "warn", tradeId: t.id, text: `Unticked: ${unticked.join(", ")}.` });

    if (t.stop_price == null) flags.push({ kind: "warn", tradeId: t.id, text: "No stop recorded, so risk can't be checked." });
    if (t.mistakes?.length) flags.push({ kind: "warn", tradeId: t.id, text: `Mistakes logged: ${t.mistakes.join(", ")}.` });
    const hot = (t.emotions ?? []).filter((e) => HOT_EMOTIONS.includes(e));
    if (hot.length) flags.push({ kind: "warn", tradeId: t.id, text: `Logged ${hot.join(" and ")}.` });
  }
  return flags;
}

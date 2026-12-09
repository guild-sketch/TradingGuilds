import { describe, expect, it } from "vitest";
import { computeTrade } from "./pnl";
import { breakdown, equityCurve, heatmap, localParts, maxDrawdown, summarize, timeSlots, type StatRow } from "./stats";
import type { TradeRow } from "./trades";

let n = 0;
function row(entry: string, points: number | null, extra: Partial<TradeRow> = {}, stop: number | null = 21000 - 10): StatRow {
  const t = {
    id: `t${++n}`, account_id: null, instrument: "MNQ", direction: "long", contracts: 1, entry_time: entry, entry_price: 21000, stop_price: stop,
    target_price: null, fees: 0, htf_bias: null, timeframe_pair: null, session: null, entry_candle: null, checklist: {}, followed_plan: null,
    emotions: [], mistakes: [], notes: null, is_backtest: false,
    trade_exits: points == null ? [] : [{ id: `x${n}`, exit_time: null, exit_price: 21000 + points, contracts: 1 }],
    ...extra,
  } as TradeRow;
  const r = computeTrade({ instrument: "MNQ", direction: "long", contracts: 1, entryPrice: 21000, stopPrice: stop, fees: 0 }, t.trade_exits.map((e) => ({ price: e.exit_price, contracts: e.contracts })));
  return { t, r };
}

describe("localParts", () => {
  it("reads Arizona weekday and time", () => {
    // 2026-12-08 14:41 UTC = Tue 07:41 in Phoenix
    expect(localParts("2026-12-08T14:41:00Z", "America/Phoenix")).toEqual({ ymd: "2026-12-08", weekday: 1, minutes: 7 * 60 + 41 });
    // 03:00 UTC Monday = Sunday 20:00 in Phoenix
    expect(localParts("2026-12-07T03:00:00Z", "America/Phoenix")).toMatchObject({ ymd: "2026-12-06", weekday: 6, minutes: 20 * 60 });
  });
});

describe("summarize and equity", () => {
  // MNQ is $2 a point; 10-point stop = $20 risk
  const rows = [
    row("2026-12-01T14:40:00Z", 20), // +40, 2R
    row("2026-12-02T14:40:00Z", -10), // -20, -1R
    row("2026-12-03T14:40:00Z", -10), // -20
    row("2026-12-04T14:40:00Z", 15), // +30
    row("2026-12-05T14:40:00Z", null), // open: ignored
  ];
  it("computes the headline numbers from closed trades only", () => {
    const s = summarize(rows);
    expect(s).toMatchObject({ trades: 4, wins: 2, winRate: 0.5, net: 30, grossWin: 70, grossLoss: -40, profitFactor: 1.75, avgWin: 35, avgLoss: -20, avgR: 0.38, expectancy: 7.5 });
    expect(s.maxDrawdown).toBe(40); // peak 40, trough 0
  });
  it("builds the running total in booking order", () => {
    const shuffled = [rows[2], rows[0], rows[3], rows[1]];
    expect(equityCurve(shuffled).map((p) => p.cum)).toEqual([40, 20, 0, 30]);
  });
  it("measures drawdown from a starting balance of zero", () => {
    expect(maxDrawdown([-20, -50, 10, -5])).toBe(50);
    expect(maxDrawdown([])).toBe(0);
  });
  it("leaves profit factor blank with no losers", () => {
    expect(summarize([row("2026-12-01T14:40:00Z", 5)]).profitFactor).toBeNull();
  });
});

describe("breakdown and heatmap", () => {
  const rows = [
    row("2026-12-01T14:40:00Z", 20, { session: "NY AM", timeframe_pair: "1H → 5m", mistakes: ["Early entry", "Moved stop"] }),
    row("2026-12-02T14:40:00Z", -10, { session: "London", timeframe_pair: "1H → 5m", mistakes: ["Early entry"] }),
    row("2026-12-03T14:40:00Z", 5, { session: "NY AM", timeframe_pair: "4H → 15m" }),
  ];
  it("groups in the given order, counting multi-tag trades in each group", () => {
    const b = breakdown(rows, ({ t }) => t.mistakes, ["Moved stop", "Early entry"]);
    expect(b.map((x) => [x.key, x.trades, x.net])).toEqual([["Moved stop", 1, 40], ["Early entry", 2, 20]]);
    const s = breakdown(rows, ({ t }) => [t.session ?? "Not set"], ["NY AM", "London"]);
    expect(s.map((x) => [x.key, x.trades, x.net, x.winRate])).toEqual([["NY AM", 2, 50, 1], ["London", 1, -20, 0]]);
  });
  it("builds a two-way grid without empty rows or columns", () => {
    const h = heatmap(rows, ({ t }) => t.session!, ({ t }) => t.timeframe_pair!, ["Asia", "London", "NY AM"], ["4H → 15m", "1H → 5m", "15m → 1m"]);
    expect(h.rows).toEqual(["London", "NY AM"]);
    expect(h.cols).toEqual(["4H → 15m", "1H → 5m"]);
    expect(h.cells["NY AM|1H → 5m"]).toMatchObject({ trades: 1, net: 40, avgR: 2 });
    expect(h.cells["London|4H → 15m"]).toBeUndefined();
  });
  it("keeps a continuous time axis when asked", () => {
    const h = heatmap(rows, ({ t }) => t.session!, () => "8:00a", [], ["7:30a", "8:00a", "8:30a"], true);
    expect(h.cols).toEqual(["7:30a", "8:00a", "8:30a"]);
  });
  it("makes 30-minute slots, or hourly ones for a spread-out day", () => {
    const s = timeSlots([7 * 60 + 41, 8 * 60 + 5, 9 * 60 + 10]);
    expect(s.order).toEqual(["7:30a", "8:00a", "8:30a", "9:00a"]);
    expect(s.keyOf(8 * 60 + 59)).toBe("8:30a");
    const wide = timeSlots([1 * 60, 13 * 60 + 30]);
    expect(wide.size).toBe(60);
    expect(wide.order[0]).toBe("1:00a");
    expect(wide.order.at(-1)).toBe("1:00p");
  });
});

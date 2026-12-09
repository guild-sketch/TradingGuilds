import { describe, expect, it } from "vitest";
import { biasFit, fmtR, isDate, meanInterval, rBreakdown, rCurve, rulesFit, summarizeR, t95, verdict, wilson } from "./backtest";
import { computeTrade } from "./pnl";
import type { StatRow } from "./stats";
import type { TradeRow } from "./trades";

let n = 0;
/** MNQ long from 21000 with a 10-point stop, so `points` / 10 is the R multiple. */
function row(points: number | null, extra: Partial<TradeRow> = {}, stop: number | null = 20990): StatRow {
  n += 1;
  const t = {
    id: `t${n}`, account_id: null, instrument: "MNQ", direction: "long", contracts: 1,
    entry_time: `2026-11-${String((n % 28) + 1).padStart(2, "0")}T14:40:00Z`, entry_price: 21000, stop_price: stop,
    target_price: null, fees: 0, htf_bias: null, timeframe_pair: null, session: null, entry_candle: null, checklist: {},
    followed_plan: null, emotions: [], mistakes: [], notes: null, is_backtest: true,
    trade_exits: points == null ? [] : [{ id: `x${n}`, exit_time: null, exit_price: 21000 + points, contracts: 1 }],
    ...extra,
  } as TradeRow;
  const r = computeTrade({ instrument: "MNQ", direction: "long", contracts: 1, entryPrice: 21000, stopPrice: stop, fees: 0 }, t.trade_exits.map((e) => ({ price: e.exit_price, contracts: e.contracts })));
  return { t, r };
}

describe("interval helpers", () => {
  it("uses the t table, then the large-sample approximation", () => {
    expect(t95(1)).toBe(12.706);
    expect(t95(30)).toBe(2.042);
    expect(t95(40)).toBeCloseTo(2.021, 2);
    expect(t95(120)).toBeCloseTo(1.98, 2);
  });
  it("gives a Wilson interval that stays inside 0..1", () => {
    const [lo, hi] = wilson(5, 10)!;
    expect(lo).toBeCloseTo(0.237, 3);
    expect(hi).toBeCloseTo(0.763, 3);
    const [lo0, hi0] = wilson(0, 5)!;
    expect(lo0).toBe(0);
    expect(hi0).toBeGreaterThan(0.4); // 0 of 5 does not prove a 0% win rate
    expect(wilson(0, 0)).toBeNull();
  });
  it("gives a t interval for the mean", () => {
    // mean 1, sample sd √(4/3) = 1.155, n 4: half-width 3.182 × 1.155 / 2 = 1.837
    expect(meanInterval([0, 0, 2, 2])).toEqual([-0.84, 2.84]);
    expect(meanInterval([1])).toBeNull();
  });
});

describe("summarizeR", () => {
  const rows = [
    row(20),   // +2R
    row(-10),  // -1R
    row(-10),  // -1R
    row(0),    // scratch
    row(15),   // +1.5R
    row(null), // still open
    row(5, {}, null), // no stop: closed but not measurable
  ];
  const s = summarizeR(rows);
  it("counts only closed trades with a stop", () => {
    expect(s).toMatchObject({ trades: 5, open: 1, unmeasured: 1, wins: 2, losses: 2, scratches: 1, winRate: 0.4 });
  });
  it("totals R and the averages", () => {
    expect(s).toMatchObject({ totalR: 1.5, avgR: 0.3, avgWinR: 1.75, avgLossR: -1, profitFactor: 1.75 });
  });
  it("finds the deepest drop and the longest run of losses", () => {
    expect(s.maxDrawdownR).toBe(2); // +2, then -1, -1
    expect(s.longestLosingRun).toBe(2);
  });
  it("handles an empty session", () => {
    expect(summarizeR([])).toMatchObject({ trades: 0, winRate: null, avgR: null, avgRange: null, totalR: 0, profitFactor: null });
  });
});

describe("rCurve and rBreakdown", () => {
  it("runs a cumulative total in booking order", () => {
    const rows = [row(20, { entry_time: "2026-11-03T15:00:00Z" }), row(-10, { entry_time: "2026-11-02T15:00:00Z" })];
    expect(rCurve(rows).map((p) => [p.r, p.cum])).toEqual([[-1, -1], [2, 1]]);
  });
  it("groups by a key, known keys first", () => {
    const rows = [row(20, { entry_candle: "C4" }), row(-10, { entry_candle: "C3" }), row(10, { entry_candle: "C3" }), row(null, { entry_candle: "C4" })];
    const b = rBreakdown(rows, ({ t }) => t.entry_candle ?? "Not set", ["C3", "C4"]);
    expect(b).toEqual([
      { key: "C3", trades: 2, wins: 1, winRate: 0.5, avgR: 0, totalR: 0 },
      { key: "C4", trades: 1, wins: 1, winRate: 1, avgR: 2, totalR: 2 },
    ]);
  });
});

describe("labels", () => {
  it("reads the trade against the HTF bias", () => {
    expect(biasFit({ direction: "long", htf_bias: "bullish" })).toBe("With bias");
    expect(biasFit({ direction: "short", htf_bias: "bullish" })).toBe("Against bias");
    expect(biasFit({ direction: "short", htf_bias: "neutral" })).toBe("Neutral bias");
    expect(biasFit({ direction: "long", htf_bias: null })).toBe("No bias set");
  });
  it("reads the checklist", () => {
    expect(rulesFit({ a: true, b: true })).toBe("All rules met");
    expect(rulesFit({ a: true, b: false })).toBe("Some rules missing");
    expect(rulesFit({})).toBe("Checklist not filled");
  });
  it("formats R with a sign", () => {
    expect(fmtR(1.5)).toBe("+1.50R");
    expect(fmtR(-1)).toBe("−1.00R");
    expect(fmtR(0)).toBe("0.00R");
    expect(fmtR(null)).toBe("—");
  });
  it("checks calendar dates", () => {
    expect(isDate("2026-02-28")).toBe(true);
    expect(isDate("2026-02-30")).toBe(false);
    expect(isDate("26-02-01")).toBe(false);
  });
});

describe("verdict", () => {
  const many = (rs: number[]) => summarizeR(rs.map((x) => row(x * 10)));
  it("will not call an edge under 20 trades", () => {
    expect(verdict(many(Array(12).fill(2))).tone).toBe("early");
  });
  it("calls an edge only when the whole likely range is above zero", () => {
    const rs = Array.from({ length: 30 }, (_, i) => (i % 3 === 0 ? -1 : 2)); // 20 wins at +2R, 10 losses
    expect(verdict(many(rs)).tone).toBe("edge");
  });
  it("calls it unclear when the range spans zero", () => {
    const rs = Array.from({ length: 30 }, (_, i) => (i % 2 === 0 ? -1 : 1.2));
    expect(verdict(many(rs)).tone).toBe("unclear");
  });
  it("calls a losing setup", () => {
    const rs = Array.from({ length: 30 }, (_, i) => (i % 4 === 0 ? 1 : -1));
    expect(verdict(many(rs)).tone).toBe("negative");
  });
});

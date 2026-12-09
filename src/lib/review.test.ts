import { describe, expect, it } from "vitest";
import { computeTrade } from "./pnl";
import { dayFlags, dayNet, isYmd, lastDayOfMonth, monthGrid, shiftDay, shiftMonth, type DayTrade } from "./review";

const A = "11111111-1111-1111-1111-111111111111";
const B = "22222222-2222-2222-2222-222222222222";
const labels = { [A]: "HTF swing", [B]: "LTF CISD" };

function trade(id: string, time: string, entry: number, stop: number | null, exit: number | null, extra: Partial<DayTrade["t"]> = {}, contracts = 1): DayTrade {
  return {
    t: { id, entry_time: time, checklist: { [A]: true, [B]: true }, followed_plan: true, mistakes: [], emotions: [], stop_price: stop, trade_exits: [], ...extra },
    r: computeTrade({ instrument: "MNQ", direction: "long", contracts, entryPrice: entry, stopPrice: stop, fees: 0 }, exit == null ? [] : [{ price: exit, contracts }]),
  };
}

describe("dates", () => {
  it("validates days", () => {
    expect(isYmd("2026-12-08")).toBe(true);
    expect(isYmd("2026-02-30")).toBe(false);
    expect(isYmd("2026-12-8")).toBe(false);
  });
  it("shifts days and months across boundaries", () => {
    expect(shiftDay("2026-12-31", 1)).toBe("2027-01-01");
    expect(shiftDay("2026-03-01", -1)).toBe("2026-02-28");
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
    expect(lastDayOfMonth("2028-02")).toBe("2028-02-29");
  });
  it("lays out December 2026 Monday-first", () => {
    const g = monthGrid("2026-12");
    expect(g[0]).toEqual([null, "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06"]); // Dec 1 is a Tuesday
    expect(g.at(-1)).toEqual(["2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", null, null, null]);
    expect(g.flat().filter(Boolean)).toHaveLength(31);
  });
});

describe("dayFlags", () => {
  const none = { max_risk_per_trade: null, max_daily_loss: null, max_trades_per_day: null };

  it("is quiet on a clean day with no limits set", () => {
    expect(dayFlags([trade("t1", "2026-12-08T16:40:00Z", 21000, 20990, 21020)], none, labels)).toEqual([]);
    expect(dayFlags([trade("t1", "2026-12-08T16:40:00Z", 21000, 20990, 21020)], null, labels)).toEqual([]);
  });

  it("flags too many trades on the first trade past the limit", () => {
    const ts = ["t1", "t2", "t3"].map((id, i) => trade(id, `2026-12-08T16:4${i}:00Z`, 21000, 20990, 21005));
    const f = dayFlags(ts, { ...none, max_trades_per_day: 2 }, labels);
    expect(f).toEqual([{ kind: "break", tradeId: "t3", text: "3 trades, over your limit of 2 a day." }]);
  });

  it("flags risk over the per-trade cap", () => {
    // 10 points x $2 x 4 contracts = $80 risk
    const f = dayFlags([trade("t1", "2026-12-08T16:40:00Z", 21000, 20990, 21020, {}, 4)], { ...none, max_risk_per_trade: 50 }, labels);
    expect(f).toEqual([{ kind: "break", tradeId: "t1", text: "Risked $80.00, over your $50.00 cap." }]);
  });

  it("flags the daily loss and trading on after hitting it", () => {
    // Each loser: -20 points x $2 = -$40
    const ts = [trade("t1", "2026-12-08T16:40:00Z", 21000, 20980, 20980), trade("t2", "2026-12-08T16:50:00Z", 21000, 20980, 20980), trade("t3", "2026-12-08T17:00:00Z", 21000, 20980, 21010)];
    expect(dayNet(ts)).toBe(-60);
    const f = dayFlags(ts, { ...none, max_daily_loss: 75 }, labels);
    expect(f).toEqual([{ kind: "break", tradeId: "t3", text: "Took a trade after reaching your $75.00 max daily loss." }]);
    const f2 = dayFlags(ts.slice(0, 2), { ...none, max_daily_loss: 75 }, labels);
    expect(f2).toEqual([{ kind: "break", text: "Day closed at -$80.00, past your $75.00 max daily loss." }]);
  });

  it("doesn't blame a trade entered while the losing trades were still open", () => {
    // Both losers close at 17:30, after the third trade was entered at 17:00
    const late = { trade_exits: [{ exit_time: "2026-12-08T17:30:00Z" }] };
    const ts = [trade("t1", "2026-12-08T16:40:00Z", 21000, 20980, 20980, late), trade("t2", "2026-12-08T16:50:00Z", 21000, 20980, 20980, late), trade("t3", "2026-12-08T17:00:00Z", 21000, 20980, 21010)];
    expect(dayFlags(ts, { ...none, max_daily_loss: 75 }, labels)).toEqual([]);
  });

  it("warns on process slips", () => {
    const f = dayFlags([
      trade("t1", "2026-12-08T16:40:00Z", 21000, null, 21020, { checklist: { [A]: true, [B]: false }, mistakes: ["Early entry"], emotions: ["Calm", "FOMO"], followed_plan: false }),
      trade("t2", "2026-12-08T17:40:00Z", 21000, 20990, 21020, { checklist: {} }),
    ], none, labels);
    expect(f.map((x) => [x.kind, x.tradeId, x.text])).toEqual([
      ["break", "t1", "You marked this trade as off-plan."],
      ["warn", "t1", "Unticked: LTF CISD."],
      ["warn", "t1", "No stop recorded, so risk can't be checked."],
      ["warn", "t1", "Mistakes logged: Early entry."],
      ["warn", "t1", "Logged FOMO."],
      ["warn", "t2", "Checklist not filled in."],
    ]);
  });

  it("ignores open trades in the day's P&L", () => {
    expect(dayNet([trade("t1", "2026-12-08T16:40:00Z", 21000, 20990, null)])).toBe(0);
  });
});

import { describe, expect, it } from "vitest";
import { accountStatus, heldPastClose, ledger, PRESETS, sizePosition, tradingDay, type AccountRules } from "./prop";
import type { TradeRow } from "./trades";

let seq = 0;
/** A closed MES trade: `points` per contract, exits at `exit` (ISO). */
function trade(entry: string, exit: string | null, points: number, opts: Partial<TradeRow> & { contracts?: number; open?: boolean } = {}): TradeRow {
  const contracts = opts.contracts ?? 1;
  return {
    id: opts.id ?? `t${++seq}`,
    account_id: "a1",
    instrument: opts.instrument ?? "MES",
    direction: "long",
    contracts,
    entry_time: entry,
    entry_price: 6000,
    stop_price: 5990,
    target_price: null,
    fees: opts.fees ?? 0,
    htf_bias: null, timeframe_pair: null, session: null, entry_candle: null,
    checklist: {}, followed_plan: null, emotions: [], mistakes: [], notes: null, is_backtest: false,
    trade_exits: opts.open ? [] : [{ id: `x${seq}`, exit_time: exit, exit_price: 6000 + points, contracts }],
  };
}

const RULES: AccountRules = {
  phase: "challenge", starting_balance: 50000, profit_target: 3000, max_loss: 1500,
  drawdown_type: "trailing_intraday", drawdown_locks: true, daily_loss_limit: null, consistency_pct: 40,
  max_contracts: 30, close_by: "15:55", fee_per_contract: null,
  payout_days: 5, payout_day_min: 200, payout_buffer: 1500, payout_max: 2500,
};
const NOW = "2026-12-11T18:00:00Z";

describe("tradingDay", () => {
  it("rolls to the next day at 5 PM Chicago, winter and summer", () => {
    expect(tradingDay("2026-12-06T23:30:00Z")).toBe("2026-12-07"); // Sun 5:30 PM CST → Monday
    expect(tradingDay("2026-12-07T21:59:00Z")).toBe("2026-12-07"); // Mon 3:59 PM CST
    expect(tradingDay("2026-12-07T23:00:00Z")).toBe("2026-12-08"); // Mon 5:00 PM CST → Tuesday
    expect(tradingDay("2026-07-06T21:30:00Z")).toBe("2026-07-06"); // Mon 4:30 PM CDT
    expect(tradingDay("2026-07-06T22:00:00Z")).toBe("2026-07-07"); // Mon 5:00 PM CDT → Tuesday
  });
});

describe("heldPastClose", () => {
  it("flags a position still open at 3:55 PM CT", () => {
    expect(heldPastClose("2026-12-07T15:00:00Z", "2026-12-07T21:54:00Z", "15:55", NOW)).toBeNull();
    expect(heldPastClose("2026-12-07T15:00:00Z", "2026-12-07T21:56:00Z", "15:55", NOW)).not.toBeNull();
  });
  it("flags an entry after the close-by time, and a weekend hold", () => {
    expect(heldPastClose("2026-12-07T21:57:00Z", "2026-12-07T21:58:00Z", "15:55", NOW)).not.toBeNull();
    expect(heldPastClose("2026-12-11T20:00:00Z", "2026-12-14T15:00:00Z", "15:55", "2026-12-15T00:00:00Z")).not.toBeNull();
  });
  it("lets an evening-session trade run into the next morning", () => {
    expect(heldPastClose("2026-12-06T23:30:00Z", "2026-12-07T15:00:00Z", "15:55", NOW)).toBeNull();
  });
  it("respects summer time", () => {
    // 3:55 PM CDT = 20:55 UTC
    expect(heldPastClose("2026-07-06T15:00:00Z", "2026-07-06T20:54:00Z", "15:55", "2026-07-07T00:00:00Z")).toBeNull();
    expect(heldPastClose("2026-07-06T15:00:00Z", "2026-07-06T20:56:00Z", "15:55", "2026-07-07T00:00:00Z")).not.toBeNull();
  });
});

describe("ledger", () => {
  it("books each exit, sharing fees by contracts", () => {
    const t = trade("2026-12-07T15:00:00Z", null, 0, { contracts: 2, fees: 2.48 });
    t.trade_exits = [
      { id: "e1", exit_time: "2026-12-07T15:10:00Z", exit_price: 6010, contracts: 1 },
      { id: "e2", exit_time: "2026-12-07T15:20:00Z", exit_price: 6020, contracts: 1 },
    ];
    const ev = ledger([t]);
    expect(ev.map((e) => Math.round(e.pnl * 100) / 100)).toEqual([48.76, 98.76]); // 10 pts × $5 − 1.24, 20 × $5 − 1.24
  });
});

describe("accountStatus", () => {
  it("needs a starting balance", () => {
    expect(accountStatus({ ...RULES, starting_balance: null }, [], NOW)).toBeNull();
  });

  it("intraday trailing max loss follows the peak and fails at the level", () => {
    // +$1,000 (200 pts × $5), then −$2,400 the next day.
    const s = accountStatus(RULES, [
      trade("2026-12-07T15:00:00Z", "2026-12-07T15:30:00Z", 200),
      trade("2026-12-08T15:00:00Z", "2026-12-08T15:30:00Z", -480),
    ], NOW)!;
    expect(s.points[1]).toMatchObject({ balance: 51000, level: 49500 });
    expect(s.balance).toBe(48600);
    expect(s.failed).toMatchObject({ balance: 48600, level: 49500 });
    expect(s.flags[0]).toMatchObject({ rule: "max_loss", kind: "break" });
    expect(s.levelIsFloor).toBe(true);
    expect(s.passed).toBe(false);
  });

  it("locks the trailing level at the starting balance", () => {
    const s = accountStatus(RULES, [trade("2026-12-07T15:00:00Z", "2026-12-07T15:30:00Z", 400)], NOW)!; // +$2,000
    expect(s.level).toBe(50000);
    expect(s.locked).toBe(true);
    expect(s.levelIsFloor).toBe(false); // locked, so the room is exact
    expect(s.room).toBe(2000);
  });

  it("end-of-day trailing ignores intraday highs", () => {
    const rules = { ...RULES, drawdown_type: "trailing_eod" as const };
    const s = accountStatus(rules, [
      trade("2026-12-07T15:00:00Z", "2026-12-07T15:30:00Z", 200), // +1,000 intraday
      trade("2026-12-07T16:00:00Z", "2026-12-07T16:30:00Z", -160), // −800, closes the day at 50,200
      trade("2026-12-08T15:00:00Z", "2026-12-08T15:30:00Z", 0),
    ], NOW)!;
    expect(s.points[1].level).toBe(48500); // peak still the start during day 1
    expect(s.points[3].level).toBe(48700); // 50,200 − 1,500 from day 2
  });

  it("static max loss never moves", () => {
    const s = accountStatus({ ...RULES, drawdown_type: "static" }, [trade("2026-12-07T15:00:00Z", "2026-12-07T15:30:00Z", 400)], NOW)!;
    expect(s.level).toBe(48500);
    expect(s.levelIsFloor).toBe(false);
  });

  it("consistency raises the profit you need when one day dominates", () => {
    const s = accountStatus(RULES, [
      trade("2026-12-07T15:00:00Z", "2026-12-07T15:30:00Z", 200), // +1,000
      trade("2026-12-08T15:00:00Z", "2026-12-08T15:30:00Z", 100), // +500
      trade("2026-12-09T15:00:00Z", "2026-12-09T15:30:00Z", 20), // +100
    ], NOW)!;
    expect(s.profit).toBe(1600);
    expect(s.consistency).toMatchObject({ ok: false, needed: 900 }); // 1,000 / 0.4 − 1,600
    expect(s.consistency!.share).toBeCloseTo(0.625);
    expect(s.target).toMatchObject({ effective: 3000, remaining: 1400 });

    const big = accountStatus(RULES, [
      trade("2026-12-07T15:00:00Z", "2026-12-07T15:30:00Z", 400), // +2,000
      trade("2026-12-08T15:00:00Z", "2026-12-08T15:30:00Z", 220), // +1,100
    ], NOW)!;
    expect(big.profit).toBe(3100);
    expect(big.target).toMatchObject({ effective: 5000, remaining: 1900 });
    expect(big.passed).toBe(false);
  });

  it("passes with the target met, consistency kept and no failure", () => {
    const days = ["07", "08", "09", "10"].map((d) => trade(`2026-12-${d}T15:00:00Z`, `2026-12-${d}T15:30:00Z`, 160)); // 4 × +800
    const s = accountStatus(RULES, days, NOW)!;
    expect(s.profit).toBe(3200);
    expect(s.consistency?.ok).toBe(true);
    expect(s.passed).toBe(true);
  });

  it("flags the daily loss limit, contract cap and close-by time", () => {
    const rules = { ...RULES, daily_loss_limit: 500, max_contracts: 30 };
    const s = accountStatus(rules, [
      trade("2026-12-07T15:00:00Z", "2026-12-07T16:00:00Z", -6, { contracts: 20 }), // −600, overlaps the next
      trade("2026-12-07T15:30:00Z", "2026-12-07T15:45:00Z", 0, { contracts: 15 }),
      trade("2026-12-08T21:00:00Z", "2026-12-08T22:30:00Z", 1), // held past 3:55 PM CT
    ], NOW)!;
    expect(s.flags.map((f) => f.rule)).toEqual(["contracts", "daily_loss", "close_by"]); // in time order
    expect(s.flags.find((f) => f.rule === "contracts")!.text).toContain("35 micro contracts");
  });

  it("warns about trades still open in the journal", () => {
    const s = accountStatus(RULES, [trade("2026-12-10T15:00:00Z", null, 0, { open: true })], NOW)!;
    expect(s.flags[0]).toMatchObject({ rule: "open_trade", kind: "warn" });
    expect(s.flags[0].text).toContain("3:55 PM CT");
  });

  it("counts payout days on a funded account", () => {
    const rules = { ...RULES, phase: "funded" as const };
    const s = accountStatus(rules, [
      trade("2026-12-07T15:00:00Z", "2026-12-07T15:30:00Z", 60), // +300
      trade("2026-12-08T15:00:00Z", "2026-12-08T15:30:00Z", 30), // +150, under $200
      trade("2026-12-09T15:00:00Z", "2026-12-09T15:30:00Z", 400), // +2,000
    ], NOW)!;
    expect(s.target).toBeNull();
    expect(s.payout).toMatchObject({ qualifying: 2, need: 5, available: 950 }); // 2,450 − 1,500 buffer
  });
});

describe("sizePosition", () => {
  it("divides the budget by the loss per contract, fees included", () => {
    const r = sizePosition({ instrument: "MNQ", entry: 21000, stop: 20990, budget: 200, feePerContract: 1 });
    expect(r).toMatchObject({ ok: true, side: "long", stopPoints: 10, ticks: 40, perContract: 21, contracts: 9, risk: 189, limitedBy: "Risk budget" });
  });

  it("keeps room above a loss limit after a full stop-out", () => {
    const r = sizePosition({ instrument: "MNQ", entry: 21000, stop: 20990, budget: 500, feePerContract: 1, caps: [{ label: "Room before max loss", dollars: 147 }] });
    expect(r).toMatchObject({ ok: true, contracts: 6, limitedBy: "Room before max loss" }); // 7 × $21 = $147 would touch the level
  });

  it("applies a contract cap", () => {
    const r = sizePosition({ instrument: "MES", entry: 6000, stop: 5999.75, budget: 1000, caps: [{ label: "Account limit", contracts: 30 }] });
    expect(r).toMatchObject({ ok: true, contracts: 30, limitedBy: "Account limit" });
  });

  it("works for shorts and gives R targets", () => {
    const r = sizePosition({ instrument: "MES", entry: 6000, stop: 6004, budget: 100 });
    if (!r.ok) throw new Error(r.error);
    expect(r.side).toBe("short");
    expect(r.contracts).toBe(5);
    expect(r.targets.map((t) => t.price)).toEqual([5996, 5992, 5988]);
  });

  it("returns zero when one contract is over budget", () => {
    expect(sizePosition({ instrument: "MES", entry: 6000, stop: 5990, budget: 40 })).toMatchObject({ ok: true, contracts: 0 });
  });

  it("rejects bad input", () => {
    expect(sizePosition({ instrument: "MES", entry: 6000.1, stop: 5990, budget: 40 }).ok).toBe(false);
    expect(sizePosition({ instrument: "MES", entry: 6000, stop: 6000, budget: 40 }).ok).toBe(false);
    expect(sizePosition({ instrument: "MES", entry: 6000, stop: 5990, budget: null }).ok).toBe(false);
  });
});

describe("PRESETS", () => {
  it("scales Arctic's One Step rules by account size", () => {
    const p = PRESETS.find((x) => x.key === "arctic-one-step-50k")!;
    expect(p.rules).toMatchObject({ starting_balance: 50000, profit_target: 3000, max_loss: 1500, max_contracts: 30, consistency_pct: 40 });
    expect(PRESETS.find((x) => x.key === "arctic-one-step-150k")!.rules.max_contracts).toBe(90);
  });
});

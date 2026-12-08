import { describe, expect, it } from "vitest";
import { computeTrade, validateTrade } from "./pnl";

describe("computeTrade", () => {
  it("MES long, single exit: 10 points × $5 × 2 contracts = $100", () => {
    const r = computeTrade(
      { instrument: "MES", direction: "long", contracts: 2, entryPrice: 6000, stopPrice: 5995, fees: 2.48 },
      [{ price: 6010, contracts: 2 }],
    );
    expect(r.grossPnl).toBe(100);
    expect(r.netPnl).toBe(97.52);
    expect(r.riskDollars).toBe(50); // 5 pts × $5 × 2
    expect(r.rMultiple).toBe(2);
    expect(r.status).toBe("closed");
  });

  it("MNQ short, three partial exits", () => {
    // Entry 21000, stop 21020 (20 pts risk). 3 contracts out at 20980, 20960, 20940.
    const r = computeTrade(
      { instrument: "MNQ", direction: "short", contracts: 3, entryPrice: 21000, stopPrice: 21020 },
      [
        { price: 20980, contracts: 1 },
        { price: 20960, contracts: 1 },
        { price: 20940, contracts: 1 },
      ],
    );
    // (20 + 40 + 60) pts × $2 = $240; risk = 20 × $2 × 3 = $120
    expect(r.grossPnl).toBe(240);
    expect(r.riskDollars).toBe(120);
    expect(r.rMultiple).toBe(2);
    expect(r.avgExitPrice).toBe(20960);
    expect(r.points).toBe(40);
  });

  it("losing trade at the stop is -1R", () => {
    const r = computeTrade(
      { instrument: "MES", direction: "long", contracts: 1, entryPrice: 6000, stopPrice: 5990 },
      [{ price: 5990, contracts: 1 }],
    );
    expect(r.grossPnl).toBe(-50);
    expect(r.rMultiple).toBe(-1);
  });

  it("partially closed trade reports open size", () => {
    const r = computeTrade(
      { instrument: "MES", direction: "long", contracts: 3, entryPrice: 6000 },
      [{ price: 6004, contracts: 1 }],
    );
    expect(r.status).toBe("partial");
    expect(r.openContracts).toBe(2);
    expect(r.grossPnl).toBe(20);
    expect(r.rMultiple).toBeNull();
  });
});

describe("validateTrade", () => {
  const base = { instrument: "MES" as const, direction: "long" as const, contracts: 2, entryPrice: 6000, stopPrice: 5995 };

  it("accepts a valid trade", () => {
    expect(validateTrade(base, [{ price: 6010, contracts: 2 }])).toEqual([]);
  });
  it("rejects over-exiting", () => {
    expect(validateTrade(base, [{ price: 6010, contracts: 3 }])).toContain(
      "Exits close more contracts than were entered.",
    );
  });
  it("rejects more than 3 exits", () => {
    const t = { ...base, contracts: 4 };
    const exits = [1, 2, 3, 4].map((i) => ({ price: 6000 + i, contracts: 1 }));
    expect(validateTrade(t, exits)).toContain("At most 3 exits per trade.");
  });
  it("rejects stop on the wrong side", () => {
    expect(validateTrade({ ...base, stopPrice: 6005 }, [])).toContain("Stop is on the wrong side of entry.");
  });
  it("rejects off-tick prices", () => {
    expect(validateTrade({ ...base, entryPrice: 6000.1 }, [])).toContain("Entry price is not on a 0.25 tick.");
  });
});

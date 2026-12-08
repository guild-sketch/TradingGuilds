import { describe, expect, it } from "vitest";
import { parseCsv } from "./csv";
import { parseMoney, parseNinjaTraderCsv, parseNtTime, toInstrument } from "./ninjatrader";

describe("parseCsv", () => {
  it("handles quotes, commas in quotes and CRLF", () => {
    expect(parseCsv('a,b\r\n"x, y","he said ""hi"""\r\n')).toEqual([["a", "b"], ["x, y", 'he said "hi"']]);
  });
});

describe("helpers", () => {
  it("parses money formats", () => {
    expect(parseMoney("$1,234.50")).toBe(1234.5);
    expect(parseMoney("($12.50)")).toBe(-12.5);
    expect(parseMoney("-$3.00")).toBe(-3);
    expect(parseMoney("")).toBeNull();
  });
  it("maps contract names", () => {
    expect(toInstrument("MES 12-26")).toBe("MES");
    expect(toInstrument("MNQ 03-27")).toBe("MNQ");
    expect(toInstrument("ES 12-26")).toBeNull();
  });
  it("converts NT local time to UTC (Chicago, winter = UTC-6)", () => {
    expect(parseNtTime("12/8/2026 8:31:05 AM", "America/Chicago")).toBe("2026-12-08T14:31:05.000Z");
    expect(parseNtTime("12/8/2026 12:05:00 PM", "America/Chicago")).toBe("2026-12-08T18:05:00.000Z");
  });
  it("handles Phoenix (no DST) and Chicago summer time", () => {
    expect(parseNtTime("7/1/2026 7:30:00 AM", "America/Phoenix")).toBe("2026-07-01T14:30:00.000Z");
    expect(parseNtTime("7/1/2026 8:30:00 AM", "America/Chicago")).toBe("2026-07-01T13:30:00.000Z");
  });
});

const CSV = `Trade number,Instrument,Account,Strategy,Market pos.,Qty,Entry price,Exit price,Entry time,Exit time,Entry name,Exit name,Profit,Cum. net profit,Commission,MAE,MFE,ETD,Bars
1,MNQ 03-27,Sim101,,Short,1,21000.00,20980.00,12/8/2026 8:31:05 AM,12/8/2026 8:40:00 AM,Sell,Target1,$40.00,$40.00,$1.24,$10.00,$45.00,$5.00,3
2,MNQ 03-27,Sim101,,Short,2,21000.00,20960.00,12/8/2026 8:31:05 AM,12/8/2026 8:52:00 AM,Sell,Target2,$160.00,$200.00,$2.48,$10.00,$170.00,$10.00,7
3,MES 03-27,Sim101,,Long,1,6000.00,5995.00,12/8/2026 9:15:00 AM,12/8/2026 9:20:00 AM,Buy,Stop,($25.00),$175.00,$1.24,$25.00,$5.00,$30.00,2
4,ES 03-27,Sim101,,Long,1,6000.00,6010.00,12/8/2026 9:15:00 AM,12/8/2026 9:20:00 AM,Buy,Exit,$500.00,$675.00,$2.50,$0.00,$500.00,$0.00,2
`;

describe("parseNinjaTraderCsv", () => {
  const r = parseNinjaTraderCsv(CSV, "America/Chicago");

  it("folds a scaled-out position into one trade with two exits", () => {
    const mnq = r.trades.find((t) => t.instrument === "MNQ")!;
    expect(mnq.contracts).toBe(3);
    expect(mnq.exits).toHaveLength(2);
    expect(mnq.fees).toBe(3.72);
    expect(mnq.ntProfit).toBe(200);
    expect(mnq.entry_time).toBe("2026-12-08T14:31:05.000Z");
  });

  it("imports the MES loser and skips the full-size ES row", () => {
    expect(r.trades).toHaveLength(2);
    expect(r.skipped).toHaveLength(1);
    expect(r.skipped[0].line).toBe(5);
  });

  it("matches NinjaTrader's profit figures (no mismatch warning)", () => {
    expect(r.warnings).toEqual([]);
  });

  it("gives the same keys on re-import, so duplicates can be skipped", () => {
    const again = parseNinjaTraderCsv(CSV, "America/Chicago");
    expect(again.trades.map((t) => t.external_key)).toEqual(r.trades.map((t) => t.external_key));
  });

  it("rejects a file that isn't a Trades export", () => {
    const bad = parseNinjaTraderCsv("Date,Amount\n1/1/2026,5\n", "America/Chicago");
    expect(bad.trades).toHaveLength(0);
    expect(bad.warnings[0]).toMatch(/Missing columns/);
  });
});

import { dayBoundary } from "./time";
describe("dayBoundary", () => {
  it("uses the app time zone (Phoenix, UTC-7)", () => {
    expect(dayBoundary("2026-12-08", "start")).toBe("2026-12-08T07:00:00.000Z");
    expect(dayBoundary("2026-12-08", "end")).toBe("2026-12-09T06:59:59.000Z");
  });
});

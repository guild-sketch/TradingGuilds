import { describe, expect, it } from "vitest";
import { ETFS, groupQuotes, normalizeQuote, tileColor } from "./etfs";

const spy = ETFS[0];

describe("normalizeQuote", () => {
  it("reads Finnhub's quote fields", () => {
    expect(normalizeQuote(spy, { c: 605.12, d: 3.02, dp: 0.5016, h: 606, l: 600.5, o: 601, pc: 602.1, t: 1765224000 }))
      .toMatchObject({ symbol: "SPY", price: 605.12, change: 3.02, changePct: 0.5, prevClose: 602.1, high: 606, low: 600.5, time: 1765224000 });
  });
  it("works out the change when Finnhub leaves it null", () => {
    expect(normalizeQuote(spy, { c: 99, d: null, dp: null, pc: 100, h: 0, l: 0, t: 1 })).toMatchObject({ change: -1, changePct: -1 });
  });
  it("drops unknown symbols and junk", () => {
    expect(normalizeQuote(spy, { c: 0, d: null, dp: null, h: 0, l: 0, o: 0, pc: 0, t: 0 })).toBeNull();
    expect(normalizeQuote(spy, { error: "You don't have access to this resource." })).toBeNull();
    expect(normalizeQuote(spy, null)).toBeNull();
  });
});

describe("tileColor", () => {
  it("is neutral grey at zero, with white text", () => {
    expect(tileColor(0)).toEqual({ bg: "#2b2e31", fg: "#ffffff", strength: 0 });
  });
  it("saturates at the full-strength mark and picks dark text on the bright poles", () => {
    expect(tileColor(2)).toEqual({ bg: "#009ceb", fg: "#05080c", strength: 1 });
    expect(tileColor(-5)).toEqual({ bg: "#ff5a6a", fg: "#05080c", strength: 1 });
  });
  it("gets stronger with size, in the right direction", () => {
    expect(tileColor(0.5).strength).toBe(0.25);
    expect(tileColor(-0.5).bg).not.toBe(tileColor(0.5).bg);
  });
});

describe("groupQuotes", () => {
  it("keeps indexes in order and sorts sectors best to worst", () => {
    const q = (symbol: string, changePct: number) => ({ ...ETFS.find((e) => e.symbol === symbol)!, price: 1, change: 0, changePct, prevClose: 1, high: 1, low: 1, time: 0 });
    const g = groupQuotes([q("QQQ", -1), q("SPY", 1), q("XLE", -0.4), q("XLK", 1.2), q("XLU", 0.3)]);
    expect(g.map(([name, qs]) => [name, qs.map((x) => x.symbol)])).toEqual([
      ["Indexes", ["QQQ", "SPY"]],
      ["Sectors", ["XLK", "XLU", "XLE"]],
    ]);
  });
});

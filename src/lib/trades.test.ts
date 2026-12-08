import { describe, expect, it } from "vitest";
import { parseTradePayload } from "./trades";

const good = {
  instrument: "MNQ",
  direction: "short",
  contracts: "3",
  entry_time: "2026-12-08T14:35:00.000Z",
  entry_price: "21000",
  stop_price: "21020",
  fees: "3.72",
  checklist: { "11111111-1111-1111-1111-111111111111": true, "not-a-uuid": true },
  exits: [
    { exit_price: "20980", contracts: "1", exit_time: "" },
    { exit_price: "20960", contracts: "2", exit_time: "" },
    { exit_price: "", contracts: "", exit_time: "" }, // blank row is ignored
  ],
};

describe("parseTradePayload", () => {
  it("accepts a valid trade, coerces numbers, ignores blank exit rows and bad checklist keys", () => {
    const r = parseTradePayload(good);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.contracts).toBe(3);
    expect(r.data.exits).toHaveLength(2);
    expect(Object.keys(r.data.checklist)).toEqual(["11111111-1111-1111-1111-111111111111"]);
  });

  it("rejects an unknown instrument", () => {
    const r = parseTradePayload({ ...good, instrument: "ES" });
    expect(r.ok).toBe(false);
  });

  it("rejects a half-filled exit", () => {
    const r = parseTradePayload({ ...good, exits: [{ exit_price: "20980", contracts: "" }] });
    expect(r.ok).toBe(false);
  });

  it("rejects exits larger than the position", () => {
    const r = parseTradePayload({ ...good, exits: [{ exit_price: "20980", contracts: "4" }] });
    expect(r.ok).toBe(false);
  });
});

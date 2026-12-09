import { describe, expect, it } from "vitest";
import {
  bucketStart, buildTimeframe, deserializeBars, firstHit, instrumentFromName, lastMinuteOf, nyOffset, parseNinjaBars,
  serializeBars, toTick, visibleAt, type Bar,
} from "./bars";

const utc = (s: string) => Date.parse(s) / 1000;
const bar = (iso: string, o: number, h: number, l: number, c: number, v = 1): Bar => ({ t: utc(iso), o, h, l, c, v });

describe("parseNinjaBars", () => {
  const text = [
    "20261202 143100;21000.25;21002.00;20999.50;21001.75;120",
    "20261202 143300;21001.00;21001.50;20998.00;20998.25;90", // out of order
    "20261202 143200;21001.75;21003.00;21001.00;21001.00;80",
    "",
    "20261202 143200;21001.75;21003.25;21001.00;21001.00;81", // duplicate time: last one wins
    "garbage line",
    "20261202 143400;21000;20990;21001;21000;5", // high below low
  ].join("\r\n");
  const r = parseNinjaBars(text);
  it("moves end-of-bar stamps to the bar's start and sorts", () => {
    expect(r.bars.map((b) => new Date(b.t * 1000).toISOString())).toEqual([
      "2026-12-02T14:30:00.000Z", "2026-12-02T14:31:00.000Z", "2026-12-02T14:32:00.000Z",
    ]);
    expect(r.bars[1]).toMatchObject({ o: 21001.75, h: 21003.25, v: 81 });
  });
  it("skips bad lines and remembers the first one", () => {
    expect(r.skipped).toBe(2);
    expect(r.firstBadLine).toBe("garbage line");
  });
  it("detects the bar spacing", () => {
    expect(r.spacing).toBe(1);
    expect(parseNinjaBars("20261202 143500;1;1;1;1;1\n20261202 144000;1;1;1;1;1\n20261202 144500;1;1;1;1;1").spacing).toBe(5);
  });
  it("keeps start-of-bar stamps when told to", () => {
    expect(parseNinjaBars("20261202 143100;1;1;1;1;1", "start").bars[0].t).toBe(utc("2026-12-02T14:31:00Z"));
  });
});

describe("file helpers", () => {
  it("reads the contract from NinjaTrader file names", () => {
    expect(instrumentFromName("MNQ 03-27.Last.txt")).toBe("MNQ");
    expect(instrumentFromName("mes_12-26.Last.txt")).toBe("MES");
    expect(instrumentFromName("NQ 12-26.Last.txt")).toBeNull();
  });
  it("round-trips the stored format", () => {
    const bars = [bar("2026-12-02T14:30:00Z", 1, 2, 0.5, 1.5, 10), bar("2026-12-02T14:31:00Z", 1.5, 1.75, 1.25, 1.25, 3)];
    expect(deserializeBars(serializeBars(bars))).toEqual(bars);
    expect(() => deserializeBars("hello")).toThrow();
  });
  it("snaps prices to the tick", () => {
    expect(toTick(21000.1)).toBe(21000);
    expect(toTick(21000.13)).toBe(21000.25);
  });
});

describe("timeframes", () => {
  it("knows New York's offset across daylight saving", () => {
    expect(nyOffset(utc("2026-12-02T15:00:00Z"))).toBe(-300);
    expect(nyOffset(utc("2026-07-01T15:00:00Z"))).toBe(-240);
  });
  it("aligns 4H bars to the 18:00 New York open, winter and summer", () => {
    // Winter: 10:00 NY = 15:00 UTC. 11:59 NY belongs to the 10:00 bar.
    expect(bucketStart(utc("2026-12-02T16:59:00Z"), 240)).toBe(utc("2026-12-02T15:00:00Z"));
    // Summer: 10:00 NY = 14:00 UTC.
    expect(bucketStart(utc("2026-07-01T15:59:00Z"), 240)).toBe(utc("2026-07-01T14:00:00Z"));
    // 19:30 NY belongs to the 18:00 bar (23:00 UTC in winter).
    expect(bucketStart(utc("2026-12-03T00:30:00Z"), 240)).toBe(utc("2026-12-02T23:00:00Z"));
  });
  it("starts the daily bar at 18:00 New York", () => {
    expect(bucketStart(utc("2026-12-02T15:00:00Z"), 1440)).toBe(utc("2026-12-01T23:00:00Z"));
  });
  it("aligns minutes-based bars to the clock", () => {
    expect(bucketStart(utc("2026-12-02T14:44:00Z"), 15)).toBe(utc("2026-12-02T14:30:00Z"));
    expect(bucketStart(utc("2026-12-02T14:44:00Z"), 60)).toBe(utc("2026-12-02T14:00:00Z"));
  });

  const minutes = [
    bar("2026-12-02T14:30:00Z", 10, 11, 9, 10.5),
    bar("2026-12-02T14:31:00Z", 10.5, 12, 10, 11.5),
    bar("2026-12-02T14:32:00Z", 11.5, 11.75, 8, 9),
    bar("2026-12-02T14:35:00Z", 9, 9.5, 8.5, 9.25),
    bar("2026-12-02T14:36:00Z", 9.25, 10, 9, 9.75),
  ];
  const tf = buildTimeframe(minutes, 5);
  it("builds complete higher-timeframe bars", () => {
    expect(tf.bars).toEqual([
      { t: utc("2026-12-02T14:30:00Z"), o: 10, h: 12, l: 8, c: 9, v: 3 },
      { t: utc("2026-12-02T14:35:00Z"), o: 9, h: 10, l: 8.5, c: 9.75, v: 2 },
    ]);
    expect([...tf.of]).toEqual([0, 0, 0, 1, 1]);
    expect(tf.first).toEqual([0, 3]);
  });
  it("shows only what was known at each minute", () => {
    const at1 = visibleAt(minutes, tf, 1);
    expect(at1.done).toEqual([]);
    expect(at1.forming).toMatchObject({ o: 10, h: 12, l: 9, c: 11.5 }); // the 14:32 drop to 8 is not known yet
    const at3 = visibleAt(minutes, tf, 3);
    expect(at3.done).toHaveLength(1);
    expect(at3.forming).toMatchObject({ o: 9, h: 9.5, l: 8.5, c: 9.25 });
  });
  it("finds the last minute of a timeframe bar", () => {
    expect(lastMinuteOf(tf, 0, minutes.length)).toBe(2);
    expect(lastMinuteOf(tf, 3, minutes.length)).toBe(4);
  });
});

describe("firstHit", () => {
  const b = [
    bar("2026-12-02T14:30:00Z", 100, 101, 99, 100),   // entry bar
    bar("2026-12-02T14:31:00Z", 100, 103, 99.5, 102),
    bar("2026-12-02T14:32:00Z", 102, 106, 97, 98),    // touches both 105 and 98
    bar("2026-12-02T14:33:00Z", 96, 97, 95, 96),      // opens below 98
  ];
  it("finds a long target", () => {
    expect(firstHit(b, 0, 3, "long", 98, 102.5)).toEqual({ index: 1, price: 102.5, reason: "target" });
  });
  it("assumes the stop when one minute touches both", () => {
    expect(firstHit(b, 0, 3, "long", 98, 105)).toEqual({ index: 2, price: 98, reason: "both" });
  });
  it("fills a gapped stop at the open", () => {
    expect(firstHit(b, 2, 3, "long", 97.5, null)).toEqual({ index: 3, price: 96, reason: "stop" });
  });
  it("works for shorts", () => {
    expect(firstHit(b, 0, 3, "short", 103.5, 99.5)).toEqual({ index: 1, price: 99.5, reason: "target" });
    expect(firstHit(b, 0, 3, "short", 102.5, 90)).toEqual({ index: 1, price: 102.5, reason: "stop" });
  });
  it("returns null when nothing is touched in range", () => {
    expect(firstHit(b, 0, 1, "long", 90, 110)).toBeNull();
  });
});

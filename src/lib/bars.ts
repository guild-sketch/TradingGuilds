// Minute bars for the replay: parsing NinjaTrader exports, building higher timeframes with no
// look-ahead, and working out when a stop or target is hit. Pure functions, tested.

/** One bar. `t` is the bar's START, in UTC seconds. */
export type Bar = { t: number; o: number; h: number; l: number; c: number; v: number };

export type ParseResult = {
  bars: Bar[];
  skipped: number;
  firstBadLine: string | null;
  /** Most common gap between bars, in minutes. 1 for a 1-minute export. */
  spacing: number | null;
};

const LINE = /^(\d{4})(\d{2})(\d{2}) (\d{2})(\d{2})(\d{2});([^;]+);([^;]+);([^;]+);([^;]+);([^;]*)$/;

/**
 * Parses a NinjaTrader 8 minute-bar export: one bar per line, "yyyyMMdd HHmmss;open;high;low;close;volume",
 * in UTC. NinjaTrader stamps exported bars with their END time by default.
 */
export function parseNinjaBars(text: string, stamps: "end" | "start" = "end", minutes = 1): ParseResult {
  const byTime = new Map<number, Bar>();
  let skipped = 0;
  let firstBadLine: string | null = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const m = LINE.exec(line);
    const nums = m ? [m[7], m[8], m[9], m[10]].map(Number) : [];
    const [o, h, l, c] = nums;
    const bad = !m || nums.some((x) => !Number.isFinite(x)) || h < Math.max(o, c) || l > Math.min(o, c);
    if (bad) {
      skipped += 1;
      firstBadLine ??= line.slice(0, 80);
      continue;
    }
    const end = Date.UTC(+m![1], +m![2] - 1, +m![3], +m![4], +m![5], +m![6]) / 1000;
    const t = stamps === "end" ? end - minutes * 60 : end;
    byTime.set(t, { t, o, h, l, c, v: Number(m![11]) || 0 });
  }
  const bars = [...byTime.values()].sort((a, b) => a.t - b.t);
  return { bars, skipped, firstBadLine, spacing: commonSpacing(bars) };
}

function commonSpacing(bars: Bar[]): number | null {
  const counts = new Map<number, number>();
  for (let i = 1; i < bars.length; i++) {
    const d = (bars[i].t - bars[i - 1].t) / 60;
    counts.set(d, (counts.get(d) ?? 0) + 1);
  }
  let best: number | null = null;
  for (const [d, n] of counts) if (best === null || n > (counts.get(best) ?? 0)) best = d;
  return best;
}

/** MES or MNQ from a NinjaTrader file name such as "MNQ 03-27.Last.txt". */
export function instrumentFromName(name: string): "MES" | "MNQ" | null {
  const m = /\b(MES|MNQ)\b/i.exec(name.replace(/[_.]/g, " "));
  return m ? (m[1].toUpperCase() as "MES" | "MNQ") : null;
}

// Stored form: a header line, then "t;o;h;l;c;v" per bar. Gzipped before upload.
const HEADER = "#tg-bars v1";
export const serializeBars = (bars: Bar[]) => [HEADER, ...bars.map((b) => `${b.t};${b.o};${b.h};${b.l};${b.c};${b.v}`)].join("\n");
export function deserializeBars(text: string): Bar[] {
  const lines = text.split("\n");
  if (lines[0] !== HEADER) throw new Error("Not a Trading Guild bar file.");
  const out: Bar[] = [];
  for (let i = 1; i < lines.length; i++) {
    const p = lines[i].split(";");
    if (p.length === 6) out.push({ t: +p[0], o: +p[1], h: +p[2], l: +p[3], c: +p[4], v: +p[5] });
  }
  return out;
}

export const TIMEFRAMES = [
  { key: "1m", minutes: 1 },
  { key: "5m", minutes: 5 },
  { key: "15m", minutes: 15 },
  { key: "1H", minutes: 60 },
  { key: "4H", minutes: 240 },
  { key: "Daily", minutes: 1440 },
] as const;
export type TfKey = (typeof TIMEFRAMES)[number]["key"];
export const tfMinutes = (key: TfKey) => TIMEFRAMES.find((t) => t.key === key)!.minutes;

const nyFormat = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", timeZoneName: "shortOffset" });
const offsetCache = new Map<number, number>();
/** New York's offset from UTC in minutes (-300 in winter, -240 in summer) at a UTC instant in seconds. */
export function nyOffset(t: number): number {
  const hour = Math.floor(t / 3600);
  let off = offsetCache.get(hour);
  if (off === undefined) {
    const name = nyFormat.formatToParts(new Date(hour * 3600 * 1000)).find((p) => p.type === "timeZoneName")?.value ?? "GMT-5";
    const m = /GMT([+-]\d+)(?::(\d+))?/.exec(name);
    off = m ? Number(m[1]) * 60 + Math.sign(Number(m[1])) * Number(m[2] ?? 0) : -300;
    offsetCache.set(hour, off);
  }
  return off;
}

/**
 * Start of the higher-timeframe bar a minute belongs to. Bars line up with the CME trading day,
 * which opens at 18:00 New York time: 4H bars start at 18:00, 22:00, 02:00, 06:00, 10:00 and 14:00
 * NY, and a daily bar runs 18:00 to 18:00. Daylight saving changes fall on a closed Sunday.
 */
export function bucketStart(t: number, minutes: number): number {
  if (minutes <= 1) return t;
  const off = nyOffset(t);
  const shifted = Math.floor(t / 60) + off + 360; // NY wall-clock minutes, with 18:00 moved to midnight
  const start = Math.floor(shifted / minutes) * minutes;
  return (start - 360 - off) * 60;
}

/** A timeframe built from minute bars: the full bars, plus which one each minute belongs to. */
export type TfIndex = { minutes: number; bars: Bar[]; first: number[]; of: Int32Array };

export function buildTimeframe(bars: Bar[], minutes: number): TfIndex {
  const out: Bar[] = [];
  const first: number[] = [];
  const of = new Int32Array(bars.length);
  let cur = Number.NaN;
  for (let i = 0; i < bars.length; i++) {
    const b = bars[i];
    const s = bucketStart(b.t, minutes);
    if (s !== cur) {
      cur = s;
      out.push({ ...b, t: s });
      first.push(i);
    } else {
      const a = out[out.length - 1];
      a.h = Math.max(a.h, b.h);
      a.l = Math.min(a.l, b.l);
      a.c = b.c;
      a.v += b.v;
    }
    of[i] = out.length - 1;
  }
  return { minutes, bars: out, first, of };
}

/**
 * What the timeframe looked like when minute bar `i` had just closed: every earlier bar in full,
 * and the current one built only from the minutes so far. Nothing after `i` is used.
 */
export function visibleAt(minuteBars: Bar[], tf: TfIndex, i: number): { done: Bar[]; forming: Bar } {
  const k = tf.of[i];
  const start = tf.first[k];
  const forming: Bar = { ...minuteBars[start], t: tf.bars[k].t };
  for (let j = start + 1; j <= i; j++) {
    const b = minuteBars[j];
    forming.h = Math.max(forming.h, b.h);
    forming.l = Math.min(forming.l, b.l);
    forming.c = b.c;
    forming.v += b.v;
  }
  return { done: tf.bars.slice(0, k), forming };
}

/** Index of the last minute bar of the timeframe bar that minute `i` falls in. */
export function lastMinuteOf(tf: TfIndex, i: number, total: number): number {
  const k = tf.of[i];
  return k + 1 < tf.first.length ? tf.first[k + 1] - 1 : total - 1;
}

export type Hit = { index: number; price: number; reason: "stop" | "target" | "both" };

/**
 * The first minute bar in (from, to] that touches the stop or the target. When one minute touches
 * both, the stop is assumed first, since a minute bar can't say which came first. A bar that opens
 * past the stop fills at its open (the gap is a real loss); the target fills at the target price.
 */
export function firstHit(bars: Bar[], from: number, to: number, side: "long" | "short", stop: number, target: number | null): Hit | null {
  const long = side === "long";
  for (let i = from + 1; i <= Math.min(to, bars.length - 1); i++) {
    const b = bars[i];
    const hitStop = long ? b.l <= stop : b.h >= stop;
    const hitTarget = target != null && (long ? b.h >= target : b.l <= target);
    if (hitStop) {
      const gapped = long ? b.o < stop : b.o > stop;
      return { index: i, price: gapped ? b.o : stop, reason: hitTarget ? "both" : "stop" };
    }
    if (hitTarget) return { index: i, price: target!, reason: "target" };
  }
  return null;
}

/** Round a price to the 0.25 tick both contracts trade in. */
export const toTick = (p: number) => Math.round(p * 4) / 4;

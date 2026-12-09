"use client";

import {
  CandlestickSeries, createChart, createSeriesMarkers, LineStyle,
  type IChartApi, type IPriceLine, type ISeriesApi, type ISeriesMarkersPluginApi, type SeriesMarker, type Time, type UTCTimestamp,
} from "lightweight-charts";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { logBacktestTrade } from "@/app/backtest/actions";
import { fmtR, type BarSetRow } from "@/lib/backtest";
import {
  bucketStart, buildTimeframe, deserializeBars, firstHit, lastMinuteOf, TIMEFRAMES, tfMinutes, toTick, visibleAt,
  type Bar, type TfIndex, type TfKey,
} from "@/lib/bars";
import { createClient } from "@/lib/supabase/client";
import { APP_TIMEZONE } from "@/lib/time";
import { SESSIONS } from "@/lib/trades";

type ChecklistItem = { id: string; label: string };
type Side = "long" | "short";
type Position = { side: Side; entryIndex: number; entry: number; stop: number; target: number | null };
type Done = { id: number; side: Side; entryIndex: number; exitIndex: number; entry: number; exit: number; r: number; reason: string; status: "saving" | "saved" | "error"; error?: string };

const NO_BARS: Bar[] = [];
const LTF_BARS = 400;
const HTF_BARS = 200;
const ICE = "#009ceb";
const LOSS = "#ff5a6a";
const input = "w-full border border-line-strong bg-ink px-3 py-2 text-sm tabular-nums placeholder:text-subtle outline-none focus:border-ice";
const label = "mb-1.5 block font-display text-[10px] font-medium uppercase tracking-[0.18em] text-subtle";
const chip = (on: boolean) => `border px-3 py-1.5 text-sm transition-colors ${on ? "border-ice bg-ice/15 text-fg" : "border-line-strong text-muted hover:text-fg"}`;

async function loadBars(path: string): Promise<Bar[]> {
  const { data, error } = await createClient().storage.from("market-data").download(path);
  if (error || !data) throw new Error(error?.message ?? "Download failed");
  const text = await new Response(data.stream().pipeThrough(new DecompressionStream("gzip"))).text();
  return deserializeBars(text);
}

/** Chart time for a bar. Daily bars open at 18:00 New York the evening before, so label them by their trading date. */
const chartTime = (t: number, minutes: number) => (minutes >= 1440 ? t + 6 * 3600 : t) as UTCTimestamp;
const toCandle = (b: Bar, minutes: number) => ({ time: chartTime(b.t, minutes), open: b.o, high: b.h, low: b.l, close: b.c });

function makeChart(el: HTMLElement, minutes: () => number): { chart: IChartApi; series: ISeriesApi<"Candlestick"> } {
  const zone = () => (minutes() >= 1440 ? "America/New_York" : APP_TIMEZONE);
  const fmt = (t: Time, opts: Intl.DateTimeFormatOptions) => new Date((t as number) * 1000).toLocaleString("en-US", { ...opts, timeZone: zone() });
  const chart = createChart(el, {
    autoSize: true,
    layout: { background: { color: "transparent" }, textColor: "#8b98a5", fontFamily: "var(--font-inter), system-ui, sans-serif", fontSize: 11, attributionLogo: true },
    grid: { vertLines: { color: "rgba(255,255,255,0.04)" }, horzLines: { color: "rgba(255,255,255,0.05)" } },
    rightPriceScale: { borderColor: "rgba(255,255,255,0.1)" },
    timeScale: {
      borderColor: "rgba(255,255,255,0.1)", rightOffset: 12, timeVisible: true, secondsVisible: false,
      tickMarkFormatter: (t: Time, type: number) =>
        type === 0 ? fmt(t, { year: "numeric" }) : type === 1 ? fmt(t, { month: "short" }) : type === 2 ? fmt(t, { month: "short", day: "numeric" }) : fmt(t, { hour: "numeric", minute: "2-digit" }),
    },
    localization: { timeFormatter: (t: Time) => fmt(t, minutes() >= 1440 ? { weekday: "short", month: "short", day: "numeric", year: "numeric" } : { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) },
    crosshair: { horzLine: { color: "rgba(0,156,235,0.5)" }, vertLine: { color: "rgba(0,156,235,0.5)" } },
  });
  const series = chart.addSeries(CandlestickSeries, {
    upColor: ICE, downColor: LOSS, borderUpColor: ICE, borderDownColor: LOSS, wickUpColor: ICE, wickDownColor: LOSS,
    priceFormat: { type: "price", precision: 2, minMove: 0.25 },
  });
  return { chart, series };
}

/**
 * Bar-by-bar replay of uploaded minute data, on a higher and a lower timeframe. The charts only
 * ever hold bars up to the replay cursor, so there is nothing ahead to peek at. Trades placed
 * here exit on their stop or target automatically and are logged to the session.
 */
export function Replay({ sessionId, barSets, checklistItems, startDay }: {
  sessionId: string;
  barSets: BarSetRow[];
  checklistItems: ChecklistItem[];
  startDay: string | null;
}) {
  const [setId, setSetId] = useState(barSets[0]?.id ?? "");
  const [data, setData] = useState<{ id: string; bars: Bar[] } | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [htfKey, setHtfKey] = useState<TfKey>("15m");
  const [ltfKey, setLtfKey] = useState<TfKey>("1m");
  const [i, setI] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(4);
  const [jump, setJump] = useState("");

  const [side, setSide] = useState<Side>("long");
  const [stop, setStop] = useState("");
  const [target, setTarget] = useState("");
  const [pick, setPick] = useState<"stop" | "target" | null>(null);
  const [pos, setPos] = useState<Position | null>(null);
  const [tags, setTags] = useState({ session: "", htf_bias: "", entry_candle: "" });
  const [checklist, setChecklist] = useState<Record<string, boolean>>({});
  const [done, setDone] = useState<Done[]>([]);
  const [note, setNote] = useState<string | null>(null);

  const bars = data?.bars ?? NO_BARS;
  const set = barSets.find((s) => s.id === setId);
  const loading = !!setId && data?.id !== setId && !loadError;

  // Load the chosen file. Keyed on the id and path, not the row object: logging a trade refreshes
  // the page's server data, and that must not reload the bars and send the replay back to the start.
  const path = set?.storage_path;
  useEffect(() => {
    if (!setId || !path) return;
    let live = true;
    loadBars(path).then(
      (b) => {
        if (!live) return;
        setData({ id: setId, bars: b });
        setLoadError(null);
        setPos(null);
        // Start at the session's first day (6:00 AM Arizona), or a day into the file for some history.
        const from = startDay ? Date.parse(`${startDay}T13:00:00Z`) / 1000 : b[0].t + 86400;
        const k = b.findIndex((x) => x.t >= from);
        setI(k > 0 ? k : Math.min(b.length - 1, 1500));
      },
      (e: Error) => live && setLoadError("Could not load the bars: " + e.message),
    );
    return () => { live = false; };
  }, [setId, path, startDay]);

  const htf = useMemo(() => (bars.length ? buildTimeframe(bars, tfMinutes(htfKey)) : null), [bars, htfKey]);
  const ltf = useMemo(() => (bars.length ? buildTimeframe(bars, tfMinutes(ltfKey)) : null), [bars, ltfKey]);

  // ----- Charts -----
  const htfEl = useRef<HTMLDivElement>(null);
  const ltfEl = useRef<HTMLDivElement>(null);
  const charts = useRef<{ h?: ReturnType<typeof makeChart>; l?: ReturnType<typeof makeChart>; hm?: ISeriesMarkersPluginApi<Time>; lm?: ISeriesMarkersPluginApi<Time> }>({});
  const tfRef = useRef({ h: 15, l: 1 });
  const pickRef = useRef(pick);
  useEffect(() => {
    tfRef.current = { h: tfMinutes(htfKey), l: tfMinutes(ltfKey) };
    pickRef.current = pick;
  }, [htfKey, ltfKey, pick]);

  useEffect(() => {
    if (!htfEl.current || !ltfEl.current) return;
    const h = makeChart(htfEl.current, () => tfRef.current.h);
    const l = makeChart(ltfEl.current, () => tfRef.current.l);
    charts.current = { h, l, hm: createSeriesMarkers(h.series, []), lm: createSeriesMarkers(l.series, []) };
    const onClick = (s: ISeriesApi<"Candlestick">) => (p: { point?: { x: number; y: number } }) => {
      const mode = pickRef.current;
      if (!mode || !p.point) return;
      const price = s.coordinateToPrice(p.point.y);
      if (price == null) return;
      (mode === "stop" ? setStop : setTarget)(String(toTick(price)));
      setPick(null);
    };
    h.chart.subscribeClick(onClick(h.series));
    l.chart.subscribeClick(onClick(l.series));
    return () => { h.chart.remove(); l.chart.remove(); charts.current = {}; };
  }, []);

  // Draw bars up to the cursor. Small forward steps update in place; anything else redraws.
  const drawn = useRef<{ key: string; i: number; hk: number; lk: number } | null>(null);
  useEffect(() => {
    const c = charts.current;
    if (!c.h || !c.l || !htf || !ltf || !bars.length) return;
    const key = `${data?.id}|${htfKey}|${ltfKey}`;
    const prev = drawn.current;
    const draw = (tf: TfIndex, s: ISeriesApi<"Candlestick">, keep: number, prevK: number | null) => {
      const k = tf.of[i];
      const { done: full, forming } = visibleAt(bars, tf, i);
      if (prevK != null && k >= prevK && k - prevK <= 1) {
        if (k > prevK) s.update(toCandle(tf.bars[prevK], tf.minutes));
        s.update(toCandle(forming, tf.minutes));
      } else {
        s.setData([...full.slice(-keep), forming].map((b) => toCandle(b, tf.minutes)));
      }
      return k;
    };
    const incremental = prev && prev.key === key && i >= prev.i;
    const hk = draw(htf, c.h.series, HTF_BARS, incremental ? prev.hk : null);
    const lk = draw(ltf, c.l.series, LTF_BARS, incremental ? prev.lk : null);
    if (!incremental) { c.h.chart.timeScale().scrollToRealTime(); c.l.chart.timeScale().scrollToRealTime(); }
    drawn.current = { key, i, hk, lk };
  }, [bars, htf, ltf, i, data?.id, htfKey, ltfKey]);

  // Entry, stop and target lines on both charts.
  const lines = useRef<{ series: ISeriesApi<"Candlestick">; line: IPriceLine }[]>([]);
  useEffect(() => {
    const c = charts.current;
    if (!c.h || !c.l) return;
    for (const { series, line } of lines.current) series.removePriceLine(line);
    lines.current = [];
    const want: { price: number; color: string; title: string; style: LineStyle }[] = [];
    const s = pos ? pos.stop : stop ? Number(stop) : null;
    const t = pos ? pos.target : target ? Number(target) : null;
    if (pos) want.push({ price: pos.entry, color: "#ecf3f8", title: pos.side === "long" ? "Long" : "Short", style: LineStyle.Solid });
    if (s != null && Number.isFinite(s)) want.push({ price: s, color: LOSS, title: "Stop", style: pos ? LineStyle.Solid : LineStyle.Dashed });
    if (t != null && Number.isFinite(t)) want.push({ price: t, color: ICE, title: "Target", style: pos ? LineStyle.Solid : LineStyle.Dashed });
    for (const w of want) {
      for (const series of [c.h.series, c.l.series]) {
        lines.current.push({ series, line: series.createPriceLine({ price: w.price, color: w.color, lineWidth: 1, lineStyle: w.style, axisLabelVisible: true, title: w.title }) });
      }
    }
  }, [pos, stop, target, data]);

  // Entry and exit marks for trades taken in this replay.
  useEffect(() => {
    const c = charts.current;
    if (!c.hm || !c.lm || !bars.length) return;
    const marks = (minutes: number): SeriesMarker<Time>[] => {
      const out: SeriesMarker<Time>[] = [];
      const at = (idx: number) => chartTime(bucketStart(bars[idx].t, minutes), minutes);
      for (const d of done) {
        if (d.exitIndex > i) continue;
        out.push({ time: at(d.entryIndex), position: d.side === "long" ? "belowBar" : "aboveBar", shape: d.side === "long" ? "arrowUp" : "arrowDown", color: "#ecf3f8", text: d.side === "long" ? "L" : "S" });
        out.push({ time: at(d.exitIndex), position: "inBar", shape: "circle", color: d.r > 0 ? ICE : d.r < 0 ? LOSS : "#8b98a5", text: fmtR(d.r, 1) });
      }
      if (pos) out.push({ time: at(pos.entryIndex), position: pos.side === "long" ? "belowBar" : "aboveBar", shape: pos.side === "long" ? "arrowUp" : "arrowDown", color: "#ecf3f8", text: pos.side === "long" ? "L" : "S" });
      return out.sort((a, b) => (a.time as number) - (b.time as number));
    };
    c.hm.setMarkers(marks(tfMinutes(htfKey)));
    c.lm.setMarkers(marks(tfMinutes(ltfKey)));
  }, [done, pos, bars, i, htfKey, ltfKey]);

  // ----- Trading -----
  const cur = bars[i];

  const close = useCallback(async (p: Position, exitIndex: number, exit: number, reason: string) => {
    const iso = (idx: number) => new Date((bars[idx].t + 60) * 1000).toISOString(); // end of that minute
    const sign = p.side === "long" ? 1 : -1;
    const r = Math.round(((sign * (exit - p.entry)) / Math.abs(p.entry - p.stop)) * 100) / 100;
    const id = Date.now();
    setPos(null);
    setPlaying(false);
    setStop("");
    setTarget("");
    setDone((d) => [...d, { id, side: p.side, entryIndex: p.entryIndex, exitIndex, entry: p.entry, exit, r, reason, status: "saving" }]);
    const fd = new FormData();
    fd.set("session_id", sessionId);
    fd.set("payload", JSON.stringify({
      instrument: set!.instrument, direction: p.side, contracts: 1, entry_time: iso(p.entryIndex), entry_price: p.entry,
      stop_price: p.stop, target_price: p.target, fees: 0,
      htf_bias: tags.htf_bias || null, timeframe_pair: `${htfKey} → ${ltfKey}`, session: tags.session || null, entry_candle: tags.entry_candle || null,
      checklist: Object.fromEntries(checklistItems.map((c) => [c.id, !!checklist[c.id]])),
      notes: `Bar replay. ${reason}`,
      exits: [{ exit_price: exit, contracts: 1, exit_time: iso(exitIndex) }],
    }));
    const res = await logBacktestTrade(null, fd);
    setDone((d) => d.map((x) => (x.id === id ? { ...x, status: res?.errors ? "error" : "saved", error: res?.errors?.join(" ") } : x)));
    setChecklist({});
  }, [bars, sessionId, set, tags, htfKey, ltfKey, checklistItems, checklist]);

  /** Move forward `n` lower-timeframe bars, stopping early if the open trade hits its stop or target. */
  const advance = useCallback((n: number) => {
    if (!ltf || !bars.length) return;
    let at = i;
    for (let s = 0; s < n && at < bars.length - 1; s++) {
      const next = lastMinuteOf(ltf, at + 1, bars.length);
      if (pos) {
        const hit = firstHit(bars, at, next, pos.side, pos.stop, pos.target);
        if (hit) {
          setI(hit.index);
          void close(pos, hit.index, hit.price, hit.reason === "target" ? "Target hit." : hit.reason === "both" ? "Stop and target in the same minute; counted as the stop." : "Stop hit.");
          return;
        }
      }
      at = next;
    }
    if (at >= bars.length - 1) setPlaying(false);
    setI(at);
  }, [ltf, bars, i, pos, close]);

  const advanceRef = useRef(advance);
  useEffect(() => { advanceRef.current = advance; }, [advance]);
  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => advanceRef.current(1), 1000 / speed);
    return () => clearInterval(id);
  }, [playing, speed]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.closest("input, select, textarea")) return;
      // Space on a focused button presses that button (it could be Buy), so only step from elsewhere.
      if (e.key === " " && el.closest("button")) return;
      if (e.key === "ArrowRight" || e.key === " ") { e.preventDefault(); advanceRef.current(1); }
      if (e.key.toLowerCase() === "p") setPlaying((p) => !p);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const stopN = stop === "" ? null : Number(stop);
  const targetN = target === "" ? null : Number(target);
  const sign = side === "long" ? 1 : -1;
  const entryNow = cur?.c ?? null;
  const problem =
    !cur ? "No bars loaded." :
    stopN == null ? "Set a stop first: type it, or press Pick and click the chart." :
    sign * (entryNow! - stopN) <= 0 ? `The stop must be ${side === "long" ? "below" : "above"} the current price.` :
    targetN != null && sign * (targetN - entryNow!) <= 0 ? `The target must be ${side === "long" ? "above" : "below"} the current price.` : null;
  const plannedR = stopN != null && targetN != null && entryNow != null && !problem ? Math.round((Math.abs(targetN - entryNow) / Math.abs(entryNow - stopN)) * 100) / 100 : null;
  const openR = pos && cur ? Math.round((((pos.side === "long" ? 1 : -1) * (cur.c - pos.entry)) / Math.abs(pos.entry - pos.stop)) * 100) / 100 : null;

  /** Change a timeframe, nudging the other so the higher one stays higher. */
  function pickTf(which: "h" | "l", key: TfKey) {
    const keys = TIMEFRAMES.map((t) => t.key);
    if (which === "h") {
      setHtfKey(key);
      if (tfMinutes(ltfKey) >= tfMinutes(key)) setLtfKey(keys[Math.max(0, keys.indexOf(key) - 1)]);
    } else {
      setLtfKey(key);
      if (tfMinutes(htfKey) <= tfMinutes(key)) setHtfKey(keys[Math.min(keys.length - 1, keys.indexOf(key) + 1)]);
    }
  }

  function enter() {
    if (problem || !cur) return;
    setPos({ side, entryIndex: i, entry: cur.c, stop: stopN!, target: targetN });
    setNote(null);
  }
  function goTo() {
    if (pos || !jump || !bars.length) return;
    const t = new Date(jump).getTime() / 1000;
    const k = bars.findIndex((b) => b.t >= t);
    if (k < 0) { setNote("That time is after the end of this file."); return; }
    setI(k);
    setNote(k === 0 ? "That's the start of the file, so there's no history before it." : null);
  }

  const tally = done.filter((d) => d.status !== "error");
  const totalR = Math.round(tally.reduce((s, d) => s + d.r, 0) * 100) / 100;
  const when = cur ? new Date((cur.t + 60) * 1000).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: APP_TIMEZONE }) : "";

  if (!barSets.length) {
    return (
      <p className="border border-line bg-glass px-5 py-4 text-sm text-muted">
        No market data for this contract yet. <Link href="/backtest/data" className="text-ice-light hover:text-fg">Add a NinjaTrader export</Link> to replay it here.
      </p>
    );
  }

  return (
    <div className="space-y-4">
      {/* Data and timeframes */}
      <div className="flex flex-wrap items-end gap-3">
        <label className="min-w-56 flex-1"><span className={label}>Market data</span>
          <select className={input} value={setId} disabled={!!pos} onChange={(e) => { setSetId(e.target.value); setData(null); setLoadError(null); }}>
            {barSets.map((s) => <option key={s.id} value={s.id}>{s.label.includes(s.instrument) ? s.label : `${s.label} (${s.instrument})`}</option>)}
          </select>
        </label>
        <label><span className={label}>Higher timeframe</span>
          <select className={input} value={htfKey} onChange={(e) => pickTf("h", e.target.value as TfKey)}>
            {TIMEFRAMES.filter((t) => t.minutes > 1).map((t) => <option key={t.key}>{t.key}</option>)}
          </select>
        </label>
        <label><span className={label}>Lower timeframe</span>
          <select className={input} value={ltfKey} onChange={(e) => pickTf("l", e.target.value as TfKey)}>
            {TIMEFRAMES.filter((t) => t.minutes < 1440).map((t) => <option key={t.key}>{t.key}</option>)}
          </select>
        </label>
        <label><span className={label}>Go to (Arizona time)</span>
          <span className="flex gap-1.5">
            <input type="datetime-local" className={input} value={jump} onChange={(e) => setJump(e.target.value)} disabled={!!pos} />
            <button type="button" onClick={goTo} disabled={!!pos || !jump} className="border border-line-strong px-3 text-sm text-muted hover:text-fg disabled:opacity-40">Go</button>
          </span>
        </label>
      </div>

      {loadError && <p className="text-sm text-loss">{loadError}</p>}
      {loading && <p className="text-sm text-subtle">Loading {set?.bar_count.toLocaleString()} bars…</p>}

      {data && (
        <>
          {/* Transport */}
          <div className="flex flex-wrap items-center gap-3 border border-line bg-glass px-4 py-3">
            <button type="button" onClick={() => advance(1)} className="bg-ice px-4 py-2 font-display text-[11px] font-semibold uppercase tracking-widest hover:bg-ice-light">
              Next {ltfKey} bar ›
            </button>
            <button type="button" onClick={() => setPlaying(!playing)} className="border border-ice/60 px-4 py-2 font-display text-[11px] uppercase tracking-widest text-ice-light hover:bg-ice hover:text-fg">
              {playing ? "Pause" : "Play"}
            </button>
            <label className="flex items-center gap-2 text-xs text-subtle">Speed
              <select className="border border-line-strong bg-ink px-2 py-1.5 text-sm text-fg" value={speed} onChange={(e) => setSpeed(Number(e.target.value))}>
                {[1, 2, 4, 8, 16].map((s) => <option key={s} value={s}>{s} bars/s</option>)}
              </select>
            </label>
            <span className="text-xs text-subtle">Keys: → or Space steps, P plays.</span>
            <span className="ml-auto text-right">
              <span className="block font-display text-[10px] uppercase tracking-[0.18em] text-subtle">Replay time</span>
              <span className="text-sm tabular-nums text-fg">{when}</span>
            </span>
          </div>
          {note && <p className="text-sm text-muted">{note}</p>}
          {pick && <p className="text-sm text-ice-light">Click either chart at the price for your {pick}.</p>}
        </>
      )}

      {/* Charts mount once data exists, so their containers have a size. */}
      <div className={`grid gap-3 lg:grid-cols-2 ${data ? "" : "hidden"}`}>
        <figure className="border border-line bg-glass">
          <figcaption className="border-b border-line px-4 py-2 font-display text-[10px] uppercase tracking-[0.18em] text-ice">{htfKey} · higher timeframe</figcaption>
          <div ref={htfEl} className={`h-[440px] ${pick ? "cursor-crosshair" : ""}`} />
        </figure>
        <figure className="border border-line bg-glass">
          <figcaption className="border-b border-line px-4 py-2 font-display text-[10px] uppercase tracking-[0.18em] text-ice">{ltfKey} · lower timeframe</figcaption>
          <div ref={ltfEl} className={`h-[440px] ${pick ? "cursor-crosshair" : ""}`} />
        </figure>
      </div>

      {data && (
        <div className="grid gap-3 lg:grid-cols-[1fr_20rem]">
          {/* Order ticket */}
          <section className="border border-ice/30 bg-glass p-5">
            {pos ? (
              <div className="flex flex-wrap items-center gap-6">
                <div>
                  <div className={label}>Open trade</div>
                  <div className={`text-lg font-semibold ${pos.side === "long" ? "text-ice-light" : "text-loss"}`}>{set?.instrument} {pos.side} @ {pos.entry}</div>
                  <div className="text-sm text-muted tabular-nums">Stop {pos.stop} · Target {pos.target ?? "none"}</div>
                </div>
                <div>
                  <div className={label}>Now</div>
                  <div className={`text-lg font-semibold tabular-nums ${openR! > 0 ? "text-gain" : openR! < 0 ? "text-loss" : ""}`}>{fmtR(openR)}</div>
                </div>
                <button type="button" onClick={() => void close(pos, i, cur.c, "Closed at market.")} className="ml-auto border border-line-strong px-4 py-2 text-sm hover:border-ice">
                  Close at {cur.c}
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="grid gap-3 md:grid-cols-[auto_1fr_1fr]">
                  <div>
                    <span className={label}>Direction</span>
                    <div className="flex gap-1.5">
                      <button type="button" className={chip(side === "long")} onClick={() => setSide("long")}>Long</button>
                      <button type="button" className={`border px-3 py-1.5 text-sm ${side === "short" ? "border-loss bg-loss/15 text-fg" : "border-line-strong text-muted hover:text-fg"}`} onClick={() => setSide("short")}>Short</button>
                    </div>
                  </div>
                  {(["stop", "target"] as const).map((k) => (
                    <div key={k}>
                      <span className={label}>{k === "stop" ? "Stop" : "Target (optional)"}</span>
                      <div className="flex gap-1.5">
                        <input className={input} type="number" step={0.25} aria-label={k === "stop" ? "Stop" : "Target"} value={k === "stop" ? stop : target}
                          onChange={(e) => (k === "stop" ? setStop : setTarget)(e.target.value)} />
                        <button type="button" onClick={() => setPick(pick === k ? null : k)} className={chip(pick === k)}>Pick</button>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="grid gap-3 md:grid-cols-3">
                  <label><span className={label}>Session</span>
                    <select className={input} value={tags.session} onChange={(e) => setTags({ ...tags, session: e.target.value })}>
                      <option value="">—</option>{SESSIONS.map((s) => <option key={s}>{s}</option>)}
                    </select>
                  </label>
                  <label><span className={label}>HTF bias</span>
                    <select className={input} value={tags.htf_bias} onChange={(e) => setTags({ ...tags, htf_bias: e.target.value })}>
                      <option value="">—</option><option value="bullish">Bullish</option><option value="bearish">Bearish</option><option value="neutral">Neutral</option>
                    </select>
                  </label>
                  <div>
                    <span className={label}>Entry candle</span>
                    <div className="flex gap-1.5">
                      {([["C3", "C3"], ["C4", "C4"], ["other", "Other"]] as const).map(([v, t]) => (
                        <button type="button" key={v} className={`${chip(tags.entry_candle === v)} flex-1`} onClick={() => setTags({ ...tags, entry_candle: tags.entry_candle === v ? "" : v })}>{t}</button>
                      ))}
                    </div>
                  </div>
                </div>
                {checklistItems.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {checklistItems.map((c) => (
                      <button type="button" key={c.id} aria-pressed={!!checklist[c.id]} onClick={() => setChecklist({ ...checklist, [c.id]: !checklist[c.id] })}
                        className={`border px-3 py-1 text-xs ${checklist[c.id] ? "border-ice bg-ice/15 text-fg" : "border-line-strong text-muted hover:text-fg"}`}>
                        {checklist[c.id] ? "✓ " : ""}{c.label}
                      </button>
                    ))}
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-4">
                  <button type="button" onClick={enter} disabled={!!problem}
                    className={`px-5 py-2 font-display text-[11px] font-semibold uppercase tracking-widest disabled:opacity-40 ${side === "long" ? "bg-ice hover:bg-ice-light" : "bg-loss/80 hover:bg-loss"}`}>
                    {side === "long" ? "Buy" : "Sell"} at {entryNow ?? "—"}
                  </button>
                  {problem ? <span className="text-sm text-subtle">{problem}</span> : plannedR != null && <span className="text-sm text-muted">Planned reward {plannedR}R</span>}
                </div>
              </div>
            )}
          </section>

          {/* This replay's trades */}
          <aside className="border border-line bg-glass p-4">
            <div className="flex items-baseline justify-between">
              <span className={label}>This replay</span>
              <span className={`text-sm font-semibold tabular-nums ${totalR > 0 ? "text-gain" : totalR < 0 ? "text-loss" : ""}`}>{tally.length ? fmtR(totalR, 1) : ""}</span>
            </div>
            {done.length === 0 ? (
              <p className="text-sm text-subtle">Trades you take here are logged to the session as they close.</p>
            ) : (
              <ul className="space-y-1.5 text-sm">
                {done.map((d) => (
                  <li key={d.id} className="flex items-baseline justify-between gap-2 border-t border-line pt-1.5">
                    <span className={d.side === "long" ? "text-ice-light" : "text-loss"}>{d.side} {d.entry} → {d.exit}</span>
                    <span className="text-right">
                      <b className={`tabular-nums ${d.r > 0 ? "text-gain" : d.r < 0 ? "text-loss" : ""}`}>{fmtR(d.r)}</b>
                      <span className="block text-[11px] text-subtle">{d.status === "saving" ? "Saving…" : d.status === "saved" ? "Logged" : d.error}</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}

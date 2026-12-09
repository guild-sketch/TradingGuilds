"use client";

import { startTransition, useActionState, useState } from "react";
import { logBacktestTrade, removeBacktestTrade, type LogState } from "@/app/backtest/actions";
import { fmtR } from "@/lib/backtest";
import { fromLocalInput } from "@/lib/datetime-input";
import { INSTRUMENTS, type Instrument } from "@/lib/pnl";
import { SESSIONS, TIMEFRAME_PAIRS } from "@/lib/trades";

type ChecklistItem = { id: string; label: string };

const input = "w-full border border-line-strong bg-ink px-3 py-2 text-sm tabular-nums placeholder:text-subtle outline-none focus:border-ice";
const label = "mb-1.5 block font-display text-[10px] font-medium uppercase tracking-[0.18em] text-subtle";
const toggleCls = (on: boolean, tone: "ice" | "loss" = "ice") =>
  `flex-1 border px-3 py-2 text-sm transition-colors ${on ? (tone === "ice" ? "border-ice bg-ice/15 text-fg" : "border-loss bg-loss/15 text-fg") : "border-line-strong text-muted hover:text-fg"}`;

const EMPTY_PRICES = { entry_price: "", stop_price: "", target_price: "", exit_price: "", notes: "" };

/**
 * Fast entry for replay. Context (contract, timeframe pair, session, bias) stays put between
 * setups; prices, the checklist and notes clear after each save. One exit per setup here;
 * open a trade from the table below to scale out or add screenshots.
 */
export function BacktestLogger({
  sessionId,
  lockedInstrument,
  startDay,
  checklistItems,
}: {
  sessionId: string;
  lockedInstrument: Instrument | null;
  /** First market date of the session (YYYY-MM-DD), used to prefill the entry time. */
  startDay: string | null;
  checklistItems: ChecklistItem[];
}) {
  const [ctx, setCtx] = useState({
    instrument: (lockedInstrument ?? "MNQ") as Instrument,
    timeframe_pair: "",
    session: "",
    htf_bias: "",
  });
  const [setup, setSetup] = useState({
    entry_time: startDay ? `${startDay}T07:30` : "",
    direction: "long" as "long" | "short",
    entry_candle: "" as "" | "C3" | "C4" | "other",
  });
  const [prices, setPrices] = useState(EMPTY_PRICES);
  const [checklist, setChecklist] = useState<Record<string, boolean>>({});
  const [undone, setUndone] = useState<string | null>(null);

  const [state, action, pending] = useActionState<LogState, FormData>(async (prev, fd) => {
    const res = await logBacktestTrade(prev, fd);
    if (res?.savedId && !res.errors) {
      setPrices(EMPTY_PRICES);
      setChecklist({});
    }
    return res;
  }, null);

  const n = (v: string) => (v === "" ? null : Number(v));
  const entry = n(prices.entry_price);
  const stop = n(prices.stop_price);
  const target = n(prices.target_price);
  const exit = n(prices.exit_price);
  const sign = setup.direction === "long" ? 1 : -1;
  const risk = entry != null && stop != null ? Math.abs(entry - stop) : null;
  const rOf = (p: number | null) => (p != null && entry != null && risk ? Math.round(((sign * (p - entry)) / risk) * 100) / 100 : null);
  const stopWrongSide = entry != null && stop != null && sign * (entry - stop) <= 0;

  const payload = JSON.stringify({
    instrument: ctx.instrument,
    direction: setup.direction,
    contracts: 1,
    entry_time: fromLocalInput(setup.entry_time),
    entry_price: prices.entry_price,
    stop_price: prices.stop_price,
    target_price: prices.target_price,
    fees: 0,
    htf_bias: ctx.htf_bias || null,
    timeframe_pair: ctx.timeframe_pair || null,
    session: ctx.session || null,
    entry_candle: setup.entry_candle || null,
    // Record every rule shown, ticked or not, so results can split "all rules met" from the rest.
    checklist: Object.fromEntries(checklistItems.map((c) => [c.id, !!checklist[c.id]])),
    notes: prices.notes,
    exits: prices.exit_price !== "" ? [{ exit_price: prices.exit_price, contracts: 1, exit_time: "" }] : [],
  });

  const setP = (k: keyof typeof prices) => (e: React.ChangeEvent<HTMLInputElement>) => setPrices({ ...prices, [k]: e.target.value });

  return (
    <section className="border border-ice/30 bg-glass p-5">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="flex items-center gap-3 text-sm font-semibold tracking-[0.15em] before:h-3 before:w-0.5 before:bg-ice">Log a setup</h2>
        <p className="text-xs text-subtle">Log every valid setup the replay gives you, winners and losers alike.</p>
      </div>

      {/* Submitted by hand rather than through the form's action prop: React resets a form after
          its action, which would blank the controlled selects that carry over between setups. */}
      <form
        className="space-y-5"
        onSubmit={(e) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          startTransition(() => action(fd));
        }}
      >
        <input type="hidden" name="session_id" value={sessionId} />
        <input type="hidden" name="payload" value={payload} />

        {/* Context: stays between setups */}
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <div>
            <span className={label}>Contract</span>
            <div className="flex gap-1.5">
              {(Object.keys(INSTRUMENTS) as Instrument[]).map((i) => (
                <button type="button" key={i} disabled={!!lockedInstrument && lockedInstrument !== i}
                  onClick={() => setCtx({ ...ctx, instrument: i })} className={`${toggleCls(ctx.instrument === i)} disabled:opacity-30`}>{i}</button>
              ))}
            </div>
          </div>
          <label><span className={label}>Timeframe pair</span>
            <input className={input} list="bt-tf-pairs" value={ctx.timeframe_pair} placeholder="e.g. 4H → 15m"
              onChange={(e) => setCtx({ ...ctx, timeframe_pair: e.target.value })} />
            <datalist id="bt-tf-pairs">{TIMEFRAME_PAIRS.map((t) => <option key={t} value={t} />)}</datalist>
          </label>
          <label><span className={label}>Session</span>
            <select className={input} value={ctx.session} onChange={(e) => setCtx({ ...ctx, session: e.target.value })}>
              <option value="">—</option>{SESSIONS.map((s) => <option key={s}>{s}</option>)}
            </select>
          </label>
          <label><span className={label}>HTF bias</span>
            <select className={input} value={ctx.htf_bias} onChange={(e) => setCtx({ ...ctx, htf_bias: e.target.value })}>
              <option value="">—</option><option value="bullish">Bullish</option><option value="bearish">Bearish</option><option value="neutral">Neutral</option>
            </select>
          </label>
        </div>

        {/* The setup */}
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <label className="col-span-2 md:col-span-1"><span className={label}>Entry time (replayed)</span>
            <input className={input} type="datetime-local" required value={setup.entry_time} onChange={(e) => setSetup({ ...setup, entry_time: e.target.value })} />
          </label>
          <div>
            <span className={label}>Direction</span>
            <div className="flex gap-1.5">
              <button type="button" onClick={() => setSetup({ ...setup, direction: "long" })} className={toggleCls(setup.direction === "long")}>Long</button>
              <button type="button" onClick={() => setSetup({ ...setup, direction: "short" })} className={toggleCls(setup.direction === "short", "loss")}>Short</button>
            </div>
          </div>
          <div className="col-span-2">
            <span className={label}>Entry candle</span>
            <div className="flex gap-1.5">
              {([["C3", "C3"], ["C4", "C4"], ["other", "Other"]] as const).map(([v, t]) => (
                <button type="button" key={v} onClick={() => setSetup({ ...setup, entry_candle: setup.entry_candle === v ? "" : v })}
                  className={toggleCls(setup.entry_candle === v)}>{t}</button>
              ))}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <label><span className={label}>Entry</span><input className={input} type="number" step={0.25} required value={prices.entry_price} onChange={setP("entry_price")} /></label>
          <label><span className={label}>Stop</span><input className={input} type="number" step={0.25} required value={prices.stop_price} onChange={setP("stop_price")} /></label>
          <label><span className={label}>Target</span><input className={input} type="number" step={0.25} value={prices.target_price} onChange={setP("target_price")} /></label>
          <label><span className={label}>Exit</span><input className={input} type="number" step={0.25} value={prices.exit_price} onChange={setP("exit_price")} placeholder="Blank = still open" /></label>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="font-display text-[10px] uppercase tracking-[0.18em] text-subtle">Outcome</span>
          <button type="button" disabled={target == null} onClick={() => setPrices({ ...prices, exit_price: prices.target_price })}
            className="border border-line-strong px-3 py-1 text-muted hover:text-fg disabled:opacity-30">Hit target</button>
          <button type="button" disabled={stop == null} onClick={() => setPrices({ ...prices, exit_price: prices.stop_price })}
            className="border border-line-strong px-3 py-1 text-muted hover:text-fg disabled:opacity-30">Hit stop</button>
          <button type="button" disabled={entry == null} onClick={() => setPrices({ ...prices, exit_price: prices.entry_price })}
            className="border border-line-strong px-3 py-1 text-muted hover:text-fg disabled:opacity-30">Breakeven</button>
          <span className="ml-auto flex gap-4 tabular-nums text-muted" aria-live="polite">
            {risk ? <span>Risk {risk} pts</span> : null}
            {target != null && rOf(target) != null && <span>Target {fmtR(rOf(target))}</span>}
            {exit != null && rOf(exit) != null && <span>Result <b className={rOf(exit)! > 0 ? "text-gain" : rOf(exit)! < 0 ? "text-loss" : "text-fg"}>{fmtR(rOf(exit))}</b></span>}
          </span>
        </div>
        {stopWrongSide && <p className="text-sm text-loss">The stop is on the wrong side of the entry for a {setup.direction}.</p>}

        {checklistItems.length > 0 && (
          <fieldset>
            <legend className={label}>Rules met (tap each one the setup had)</legend>
            <div className="flex flex-wrap gap-1.5">
              {checklistItems.map((c) => (
                <button type="button" key={c.id} aria-pressed={!!checklist[c.id]} onClick={() => setChecklist({ ...checklist, [c.id]: !checklist[c.id] })}
                  className={`border px-3 py-1 text-xs transition-colors ${checklist[c.id] ? "border-ice bg-ice/15 text-fg" : "border-line-strong text-muted hover:text-fg"}`}>
                  {checklist[c.id] ? "✓ " : ""}{c.label}
                </button>
              ))}
            </div>
          </fieldset>
        )}

        <label className="block"><span className={label}>Note</span>
          <input className={input} maxLength={500} value={prices.notes} onChange={setP("notes")} placeholder="Optional: what made it valid, or what you'd question" />
        </label>

        <div className="flex flex-wrap items-center gap-4">
          <button disabled={pending || stopWrongSide} className="bg-ice px-5 py-2 font-display text-[11px] font-semibold uppercase tracking-widest transition-colors hover:bg-ice-light disabled:opacity-50">
            {pending ? "Saving…" : "Log setup"}
          </button>
          {state?.errors && <span className="text-sm text-loss">{state.errors.join(" ")}</span>}
          {state?.savedId && !state.errors && !pending && (
            state.savedId === undone
              ? <span className="text-sm text-muted">Removed it.</span>
              : <span className="text-sm text-gain">Logged {state.savedR != null ? fmtR(state.savedR) : "(still open)"}.</span>
          )}
        </div>
      </form>
      {state?.savedId && !state.errors && !pending && state.savedId !== undone && (
        <form action={async (fd) => { await removeBacktestTrade(fd); setUndone(String(fd.get("id"))); }} className="mt-2">
          <input type="hidden" name="id" value={state.savedId} />
          <input type="hidden" name="session_id" value={sessionId} />
          <button className="text-xs text-subtle underline-offset-2 hover:text-fg hover:underline">Undo that one</button>
        </form>
      )}
    </section>
  );
}

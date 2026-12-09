"use client";

import Link from "next/link";
import { useActionState, useMemo, useState } from "react";
import { saveTrade, type SaveState } from "@/app/journal/actions";
import { fromLocalInput, toLocalInput } from "@/lib/datetime-input";
import { computeTrade, INSTRUMENTS, MAX_EXITS, type Instrument } from "@/lib/pnl";
import { EMOTIONS, MISTAKES, money, SESSIONS, TIMEFRAME_PAIRS, type TradeRow } from "@/lib/trades";

type ChecklistItem = { id: string; label: string };
type Account = { id: string; name: string };
type ExitDraft = { exit_time: string; exit_price: string; contracts: string };


const input = "w-full rounded-sm border border-line-strong bg-ink px-3 py-2 text-sm placeholder:text-subtle outline-none transition-colors focus:border-ice";
const label = "mb-1.5 block font-display text-[10px] font-medium uppercase tracking-[0.18em] text-subtle";

export function TradeForm({
  trade,
  checklistItems,
  accounts,
  maxRisk = null,
}: {
  trade?: TradeRow;
  checklistItems: ChecklistItem[];
  accounts: Account[];
  /** Per-trade risk cap from the playbook; the form warns (but still saves) above it. */
  maxRisk?: number | null;
}) {
  const [state, action, pending] = useActionState<SaveState, FormData>(saveTrade, null);

  const [f, setF] = useState({
    account_id: trade?.account_id ?? accounts[0]?.id ?? "",
    instrument: (trade?.instrument ?? "MES") as Instrument,
    direction: trade?.direction ?? "long",
    contracts: String(trade?.contracts ?? 1),
    entry_time: toLocalInput(trade?.entry_time ?? new Date().toISOString()),
    entry_price: trade?.entry_price != null ? String(trade.entry_price) : "",
    stop_price: trade?.stop_price != null ? String(trade.stop_price) : "",
    target_price: trade?.target_price != null ? String(trade.target_price) : "",
    fees: String(trade?.fees ?? ""),
    htf_bias: trade?.htf_bias ?? "",
    timeframe_pair: trade?.timeframe_pair ?? "",
    session: trade?.session ?? "",
    entry_candle: trade?.entry_candle ?? "",
    followed_plan: trade?.followed_plan ?? null,
    notes: trade?.notes ?? "",
    is_backtest: trade?.is_backtest ?? false,
  });
  const [checklist, setChecklist] = useState<Record<string, boolean>>(trade?.checklist ?? {});
  const [emotions, setEmotions] = useState<string[]>(trade?.emotions ?? []);
  const [mistakes, setMistakes] = useState<string[]>(trade?.mistakes ?? []);
  const [exits, setExits] = useState<ExitDraft[]>(
    trade?.trade_exits.length
      ? trade.trade_exits.map((e) => ({ exit_time: toLocalInput(e.exit_time), exit_price: String(e.exit_price), contracts: String(e.contracts) }))
      : [{ exit_time: "", exit_price: "", contracts: "" }],
  );

  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setF({ ...f, [k]: e.target.value });
  const toggle = (list: string[], setList: (l: string[]) => void, v: string) =>
    setList(list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const setExit = (i: number, k: keyof ExitDraft, v: string) => setExits(exits.map((e, j) => (j === i ? { ...e, [k]: v } : e)));

  const filledExits = exits.filter((e) => e.exit_price !== "" && e.contracts !== "");
  const preview = useMemo(() => {
    const entry = Number(f.entry_price);
    const contracts = Number(f.contracts);
    if (!f.entry_price || !contracts) return null;
    return computeTrade(
      { instrument: f.instrument, direction: f.direction as "long" | "short", contracts, entryPrice: entry, stopPrice: f.stop_price ? Number(f.stop_price) : null, fees: Number(f.fees) || 0 },
      filledExits.map((e) => ({ price: Number(e.exit_price), contracts: Number(e.contracts) })),
    );
  }, [f, filledExits]);

  const payload = JSON.stringify({
    ...f,
    entry_time: fromLocalInput(f.entry_time),
    account_id: f.account_id || null,
    // Record every rule shown, ticked or not, so the daily review can tell what was skipped.
    checklist: { ...checklist, ...Object.fromEntries(checklistItems.map((c) => [c.id, !!checklist[c.id]])) },
    emotions,
    mistakes,
    exits: exits.map((e) => ({ ...e, exit_time: fromLocalInput(e.exit_time) })),
  });

  const pv = INSTRUMENTS[f.instrument].pointValue;

  return (
    <form action={action} className="space-y-8">
      <input type="hidden" name="payload" value={payload} />
      {trade && <input type="hidden" name="id" value={trade.id} />}

      {state?.errors && (
        <ul className="rounded-sm border border-red-800 bg-red-950/50 p-3 text-sm text-red-300">
          {state.errors.map((e) => <li key={e}>{e}</li>)}
        </ul>
      )}

      {/* Execution */}
      <section className="space-y-4">
        <h2 className="flex items-center gap-3 text-sm font-semibold tracking-[0.15em] before:h-3 before:w-0.5 before:bg-ice">Execution</h2>
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          <div>
            <span className={label}>Contract</span>
            <div className="flex gap-2">
              {(Object.keys(INSTRUMENTS) as Instrument[]).map((i) => (
                <button type="button" key={i} onClick={() => setF({ ...f, instrument: i })}
                  className={`flex-1 rounded-sm border px-3 py-2 text-sm ${f.instrument === i ? "border-ice bg-ice/15 text-fg" : "border-line-strong"}`}>{i}</button>
              ))}
            </div>
          </div>
          <div>
            <span className={label}>Direction</span>
            <div className="flex gap-2">
              {(["long", "short"] as const).map((d) => (
                <button type="button" key={d} onClick={() => setF({ ...f, direction: d })}
                  className={`flex-1 rounded-sm border px-3 py-2 text-sm capitalize ${f.direction === d ? (d === "long" ? "border-ice bg-ice/15 text-fg" : "border-red-500 bg-red-950") : "border-line-strong"}`}>{d}</button>
              ))}
            </div>
          </div>
          <label><span className={label}>Contracts</span><input className={input} type="number" min={1} step={1} value={f.contracts} onChange={set("contracts")} /></label>
          <label><span className={label}>Entry time</span><input className={input} type="datetime-local" value={f.entry_time} onChange={set("entry_time")} /></label>
          <label><span className={label}>Entry price</span><input className={input} type="number" step={0.25} value={f.entry_price} onChange={set("entry_price")} /></label>
          <label><span className={label}>Stop</span><input className={input} type="number" step={0.25} value={f.stop_price} onChange={set("stop_price")} /></label>
          <label><span className={label}>Target</span><input className={input} type="number" step={0.25} value={f.target_price} onChange={set("target_price")} /></label>
          <label><span className={label}>Total fees ($)</span><input className={input} type="number" step={0.01} min={0} value={f.fees} onChange={set("fees")} /></label>
          {accounts.length > 1 && (
            <label><span className={label}>Account</span>
              <select className={input} value={f.account_id} onChange={set("account_id")}>
                {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </label>
          )}
        </div>

        <div>
          <span className={label}>Exits (up to {MAX_EXITS}, for scaling out)</span>
          <div className="space-y-2">
            {exits.map((e, i) => (
              <div key={i} className="grid grid-cols-[1fr_1fr_1fr_auto] gap-2">
                <input className={input} type="number" step={0.25} placeholder="Exit price" value={e.exit_price} onChange={(ev) => setExit(i, "exit_price", ev.target.value)} />
                <input className={input} type="number" min={1} step={1} placeholder="Contracts" value={e.contracts} onChange={(ev) => setExit(i, "contracts", ev.target.value)} />
                <input className={input} type="datetime-local" value={e.exit_time} onChange={(ev) => setExit(i, "exit_time", ev.target.value)} />
                <button type="button" onClick={() => setExits(exits.filter((_, j) => j !== i))} className="px-2 text-subtle hover:text-loss" aria-label="Remove exit">×</button>
              </div>
            ))}
          </div>
          {exits.length < MAX_EXITS && (
            <button type="button" onClick={() => setExits([...exits, { exit_time: "", exit_price: "", contracts: "" }])}
              className="mt-2 text-sm text-ice-light hover:text-fg">+ Add exit</button>
          )}
        </div>

        {preview && (
          <div className="flex flex-wrap gap-6 rounded-sm border border-line bg-glass p-3 text-sm">
            <span>Net <b className={preview.netPnl >= 0 ? "text-gain" : "text-loss"}>{money(preview.netPnl)}</b></span>
            <span>Gross {money(preview.grossPnl)}</span>
            <span>Avg points {preview.points}</span>
            <span>R {preview.rMultiple ?? "—"}</span>
            <span>Risk {preview.riskDollars != null ? money(preview.riskDollars) : "—"}</span>
            <span className="text-subtle">{f.instrument}: ${pv}/point · {preview.status}{preview.openContracts > 0 ? ` (${preview.openContracts} open)` : ""}</span>
          </div>
        )}
        {maxRisk != null && preview?.riskDollars != null && preview.riskDollars > maxRisk && (
          <p className="border border-loss/40 bg-loss/10 p-3 text-sm text-loss">
            Risk of {money(preview.riskDollars)} is over your playbook limit of {money(maxRisk)} per trade.
          </p>
        )}
      </section>

      {/* Model */}
      <section className="space-y-4">
        <h2 className="flex items-center gap-3 text-sm font-semibold tracking-[0.15em] before:h-3 before:w-0.5 before:bg-ice">Fractal model</h2>
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          <label><span className={label}>HTF bias</span>
            <select className={input} value={f.htf_bias} onChange={set("htf_bias")}>
              <option value="">—</option><option value="bullish">Bullish</option><option value="bearish">Bearish</option><option value="neutral">Neutral</option>
            </select>
          </label>
          <label><span className={label}>Timeframe pair</span>
            <input className={input} list="tf-pairs" value={f.timeframe_pair} onChange={set("timeframe_pair")} placeholder="4H → 15m" />
            <datalist id="tf-pairs">{TIMEFRAME_PAIRS.map((t) => <option key={t} value={t} />)}</datalist>
          </label>
          <label><span className={label}>Session</span>
            <select className={input} value={f.session} onChange={set("session")}>
              <option value="">—</option>{SESSIONS.map((s) => <option key={s}>{s}</option>)}
            </select>
          </label>
          <label><span className={label}>Entry candle</span>
            <select className={input} value={f.entry_candle} onChange={set("entry_candle")}>
              <option value="">—</option><option value="C3">C3</option><option value="C4">C4</option><option value="other">Other</option>
            </select>
          </label>
        </div>
        {checklistItems.length > 0 && (
          <div>
            <span className={label}>Checklist</span>
            <div className="space-y-1">
              {checklistItems.map((c) => (
                <label key={c.id} className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={!!checklist[c.id]} onChange={(e) => setChecklist({ ...checklist, [c.id]: e.target.checked })} />
                  {c.label}
                </label>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Review */}
      <section className="space-y-4">
        <h2 className="flex items-center gap-3 text-sm font-semibold tracking-[0.15em] before:h-3 before:w-0.5 before:bg-ice">Review</h2>
        <div>
          <span className={label}>Followed the plan?</span>
          <div className="flex gap-2">
            {([[true, "Yes"], [false, "No"]] as const).map(([v, t]) => (
              <button type="button" key={t} onClick={() => setF({ ...f, followed_plan: f.followed_plan === v ? null : v })}
                className={`rounded-sm border px-4 py-1.5 text-sm ${f.followed_plan === v ? "border-ice bg-ice/15 text-fg" : "border-line-strong"}`}>{t}</button>
            ))}
          </div>
        </div>
        <Chips title="Emotions" options={EMOTIONS} selected={emotions} onToggle={(v) => toggle(emotions, setEmotions, v)} />
        <Chips title="Mistakes" options={MISTAKES} selected={mistakes} onToggle={(v) => toggle(mistakes, setMistakes, v)} />
        <label className="block"><span className={label}>Notes</span>
          <textarea className={`${input} min-h-32`} value={f.notes} onChange={set("notes")} placeholder="What did you see? What would you do differently?" />
        </label>
        {trade?.backtest_session_id ? (
          <p className="text-sm text-muted">
            Backtest trade, part of a{" "}
            <Link href={`/backtest/${trade.backtest_session_id}`} className="text-ice-light hover:text-fg">backtest session</Link>.
          </p>
        ) : (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={f.is_backtest} onChange={(e) => setF({ ...f, is_backtest: e.target.checked })} />
            This is a backtest trade (kept separate from live stats)
          </label>
        )}
      </section>

      <button disabled={pending} className="rounded-sm bg-ice px-6 py-2.5 font-display text-xs font-semibold uppercase tracking-widest hover:bg-ice-light disabled:opacity-50">
        {pending ? "Saving…" : trade ? "Save changes" : "Log trade"}
      </button>
    </form>
  );
}

function Chips({ title, options, selected, onToggle }: { title: string; options: string[]; selected: string[]; onToggle: (v: string) => void }) {
  return (
    <div>
      <span className={label}>{title}</span>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <button type="button" key={o} onClick={() => onToggle(o)}
            className={`rounded-full border px-3 py-1 text-xs ${selected.includes(o) ? "border-ice bg-ice/15 text-fg" : "border-line-strong text-muted"}`}>{o}</button>
        ))}
      </div>
    </div>
  );
}

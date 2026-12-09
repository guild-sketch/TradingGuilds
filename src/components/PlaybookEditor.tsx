"use client";

import { useActionState, useState } from "react";
import { savePlaybook, type PlaybookState } from "@/app/playbook/actions";
import { fmtDateTime } from "@/lib/time";
import { money } from "@/lib/trades";

export type Playbook = {
  name: string;
  setup: string | null;
  entry_rules: string | null;
  invalidation: string | null;
  management: string | null;
  sessions: string | null;
  no_trade: string | null;
  max_risk_per_trade: number | null;
  max_daily_loss: number | null;
  max_trades_per_day: number | null;
  updated_at: string | null;
};

export const SECTIONS: { key: keyof Playbook; title: string; prompt: string }[] = [
  { key: "setup", title: "The setup", prompt: "What are you looking for? Timeframe pairings, what makes a valid HTF swing and Candle 2, what the market has to show you first." },
  { key: "entry_rules", title: "Entry", prompt: "Exactly when you get in: C3 or C4, what lower-timeframe confirmation you need, order type." },
  { key: "invalidation", title: "Invalidation and stop", prompt: "Where the stop goes and why. What tells you the idea is wrong before entry." },
  { key: "management", title: "Targets and management", prompt: "Where you take profit, when you scale out, when you move the stop." },
  { key: "sessions", title: "When you trade", prompt: "Sessions and time windows you trade, and how long you'll sit waiting." },
  { key: "no_trade", title: "When not to trade", prompt: "News, conditions, mood, or results that mean you stay flat today." },
];

const input = "w-full border border-line-strong bg-ink px-3 py-2 text-sm placeholder:text-subtle outline-none focus:border-ice";
const label = "mb-1.5 block font-display text-[10px] font-medium uppercase tracking-[0.18em] text-subtle";
const sectionTitle = "flex items-center gap-3 text-sm font-semibold tracking-[0.15em] before:h-3 before:w-0.5 before:bg-ice";

export function PlaybookEditor({ playbook }: { playbook: Playbook }) {
  const empty = SECTIONS.every((s) => !playbook[s.key]);
  const [editing, setEditing] = useState(empty);
  const [state, action, pending] = useActionState<PlaybookState, FormData>(async (prev, fd) => {
    const res = await savePlaybook(prev, fd);
    if (res?.ok) setEditing(false); // back to the read view once it's saved
    return res;
  }, null);

  if (!editing) {
    return (
      <div className="space-y-8">
        <div className="flex items-center justify-between">
          <p className="text-xs text-subtle">{playbook.updated_at ? `Last updated ${fmtDateTime(playbook.updated_at, { dateStyle: "medium" })}` : ""}</p>
          <button onClick={() => setEditing(true)} className="border border-ice/60 px-3 py-1.5 font-display text-[10px] uppercase tracking-widest text-ice-light hover:bg-ice hover:text-fg">Edit playbook</button>
        </div>
        {SECTIONS.map((s) => (
          <section key={s.key} className="space-y-2">
            <h2 className={sectionTitle}>{s.title}</h2>
            {playbook[s.key] ? (
              <p className="whitespace-pre-wrap text-sm leading-relaxed text-fg/90">{playbook[s.key] as string}</p>
            ) : (
              <p className="text-sm italic text-subtle">{s.prompt}</p>
            )}
          </section>
        ))}
      </div>
    );
  }

  return (
    <form action={action} className="space-y-6">
      <label className="block"><span className={label}>Playbook name</span>
        <input name="name" defaultValue={playbook.name} className={input} />
      </label>
      {SECTIONS.map((s) => (
        <label key={s.key} className="block">
          <span className={label}>{s.title}</span>
          <textarea name={s.key} defaultValue={(playbook[s.key] as string | null) ?? ""} placeholder={s.prompt} className={`${input} min-h-28`} />
        </label>
      ))}
      <fieldset className="grid gap-4 border border-line bg-glass p-4 sm:grid-cols-3">
        <legend className="px-2 font-display text-[10px] uppercase tracking-[0.18em] text-ice">Risk limits</legend>
        <label><span className={label}>Max risk per trade ($)</span>
          <input name="max_risk_per_trade" inputMode="decimal" defaultValue={playbook.max_risk_per_trade ?? ""} placeholder="e.g. 50" className={input} />
        </label>
        <label><span className={label}>Max daily loss ($)</span>
          <input name="max_daily_loss" inputMode="decimal" defaultValue={playbook.max_daily_loss ?? ""} placeholder="e.g. 150" className={input} />
        </label>
        <label><span className={label}>Max trades per day</span>
          <input name="max_trades_per_day" inputMode="numeric" defaultValue={playbook.max_trades_per_day ?? ""} placeholder="e.g. 2" className={input} />
        </label>
        <p className="text-xs text-subtle sm:col-span-3">Leave blank until you&apos;ve decided. Once set, the trade form warns when a trade risks more than your cap, and the daily review flags rule breaks.</p>
      </fieldset>
      <div className="flex items-center gap-4">
        <button disabled={pending} className="bg-ice px-6 py-2.5 font-display text-xs font-semibold uppercase tracking-widest hover:bg-ice-light disabled:opacity-50">{pending ? "Saving…" : "Save playbook"}</button>
        {!empty && <button type="button" onClick={() => setEditing(false)} className="font-display text-[10px] uppercase tracking-widest text-subtle hover:text-fg">Cancel</button>}
        {state?.error && <span className="text-sm text-loss">{state.error}</span>}
      </div>
    </form>
  );
}

export function RiskLimits({ playbook }: { playbook: Playbook }) {
  const rows: [string, string][] = [
    ["Max risk per trade", playbook.max_risk_per_trade != null ? money(Number(playbook.max_risk_per_trade)) : "Not set"],
    ["Max daily loss", playbook.max_daily_loss != null ? money(Number(playbook.max_daily_loss)) : "Not set"],
    ["Max trades per day", playbook.max_trades_per_day != null ? String(playbook.max_trades_per_day) : "Not set"],
  ];
  return (
    <div className="border border-line bg-glass">
      <div className="border-b border-line px-4 py-3 font-display text-[10px] uppercase tracking-[0.18em] text-ice">Risk limits</div>
      <dl className="divide-y divide-line">
        {rows.map(([k, v]) => (
          <div key={k} className="flex items-center justify-between px-4 py-3 text-sm">
            <dt className="text-muted">{k}</dt>
            <dd className={`font-display tracking-wide ${v === "Not set" ? "text-subtle" : ""}`}>{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

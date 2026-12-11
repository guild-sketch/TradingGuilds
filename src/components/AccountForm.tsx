"use client";

import { useActionState, useState } from "react";
import { createAccount, updateAccount, type AccountState } from "@/app/risk/actions";
import { DRAWDOWN_TYPES, PHASES, PRESETS, type AccountRow, type AccountRules } from "@/lib/prop";
import { Segmented } from "./ReviewForm";

const input = "w-full border border-line-strong bg-ink px-3 py-2 text-sm placeholder:text-subtle outline-none focus:border-ice";
const label = "mb-1.5 block font-display text-[10px] font-medium uppercase tracking-[0.18em] text-subtle";
const hint = "mt-1 block text-[11px] text-subtle";
const button = "bg-ice px-5 py-2 font-display text-[11px] font-semibold uppercase tracking-widest transition-colors hover:bg-ice-light disabled:opacity-50";

type Defaults = Partial<AccountRules> & { name?: string; firm?: string | null; platform?: string | null; rules_source?: string | null; rules_checked_on?: string | null };
const str = (v: unknown) => (v === null || v === undefined ? "" : String(v));

/** New-account form (with firm presets), or the edit form when `account` is given. */
export function AccountForm({ account, onSaved, onCancel }: { account?: AccountRow; onSaved?: () => void; onCancel?: () => void }) {
  const [presetKey, setPresetKey] = useState("");
  const [state, action, pending] = useActionState<AccountState, FormData>(async (prev, fd) => {
    const res = account ? await updateAccount(prev, fd) : await createAccount(prev, fd);
    if (res?.ok) onSaved?.();
    return res;
  }, null);

  const preset = PRESETS.find((p) => p.key === presetKey);
  const base: Defaults = preset
    ? { ...preset.rules, name: `${preset.firm} ${(preset.rules.starting_balance ?? 0) / 1000}K challenge`, firm: preset.firm, platform: preset.platform, rules_source: preset.source, rules_checked_on: preset.checkedOn }
    : account ?? { phase: "challenge", platform: "NinjaTrader" };
  // React clears a form after its action runs; after a failed save, refill it with what was typed.
  const v = (k: keyof Defaults) => state?.values?.[k] ?? str(base[k]);
  const [ddType, setDdType] = useState(v("drawdown_type"));

  return (
    <form action={action} className="space-y-6">
      {account && <input type="hidden" name="id" value={account.id} />}
      {state?.errors && (
        <ul className="border border-loss/40 bg-loss/10 p-3 text-sm text-loss">
          {state.errors.map((e) => <li key={e}>{e}</li>)}
        </ul>
      )}

      {!account && (
        <label className="block max-w-md"><span className={label}>Start from</span>
          <select value={presetKey} onChange={(e) => { setPresetKey(e.target.value); const p = PRESETS.find((x) => x.key === e.target.value); setDdType(p ? str(p.rules.drawdown_type) : ""); }} className={input}>
            <option value="">Blank: enter the rules yourself</option>
            {PRESETS.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
          </select>
          <span className={hint}>Presets fill in a firm&apos;s published rules. Check them against the firm&apos;s site before you pay for an account.</span>
        </label>
      )}

      {/* Remount the fields when a preset is picked, so its values become the defaults. */}
      <div key={presetKey} className="space-y-6">
        <input type="hidden" name="rules_source" value={v("rules_source")} />
        <input type="hidden" name="rules_checked_on" value={v("rules_checked_on")} />

        <div className="grid gap-4 md:grid-cols-3">
          <label><span className={label}>Name</span>
            <input name="name" required maxLength={80} defaultValue={v("name")} className={input} placeholder="Arctic 50K challenge" />
          </label>
          <label><span className={label}>Firm</span>
            <input name="firm" maxLength={80} defaultValue={v("firm")} className={input} placeholder="Personal, or the prop firm" />
          </label>
          <label><span className={label}>Platform</span>
            <input name="platform" maxLength={60} defaultValue={v("platform")} className={input} placeholder="NinjaTrader" />
          </label>
          <div className="md:col-span-3">
            <Segmented name="phase" label="Stage" value={v("phase") || "personal"} options={PHASES} />
          </div>
        </div>

        <fieldset className="grid gap-4 border-t border-line pt-5 md:grid-cols-3">
          <legend className="sr-only">Balance and loss rules</legend>
          <Money name="starting_balance" title="Starting balance" value={v("starting_balance")} />
          <Money name="profit_target" title="Profit target" value={v("profit_target")} help="Profit needed to pass. Leave empty on a funded or personal account." />
          <Money name="max_loss" title="Max loss" value={v("max_loss")} help="How far the account can fall before it fails." />
          <label><span className={label}>Max-loss type</span>
            <select name="drawdown_type" defaultValue={v("drawdown_type")} onChange={(e) => setDdType(e.target.value)} className={input}>
              <option value="">Static, or no max loss</option>
              {DRAWDOWN_TYPES.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
            </select>
            <span className={hint}>{DRAWDOWN_TYPES.find((d) => d.value === ddType)?.help ?? "Fixed below the starting balance."}</span>
          </label>
          <label className="flex items-start gap-2.5 self-center text-sm text-muted">
            <input type="checkbox" name="drawdown_locks" defaultChecked={v("drawdown_locks") === "true" || v("drawdown_locks") === "on"} disabled={!ddType || ddType === "static"} className="mt-0.5" />
            <span>Stops trailing at the starting balance</span>
          </label>
          <Money name="daily_loss_limit" title="Daily loss limit" value={v("daily_loss_limit")} help="Empty if the firm has none." />
          <label><span className={label}>Consistency rule (%)</span>
            <input name="consistency_pct" inputMode="decimal" defaultValue={v("consistency_pct")} className={input} placeholder="e.g. 40" />
            <span className={hint}>Best day as a share of total profit, at most this.</span>
          </label>
          <label><span className={label}>Max micro contracts</span>
            <input name="max_contracts" inputMode="numeric" defaultValue={v("max_contracts")} className={input} placeholder="e.g. 30" />
            <span className={hint}>Open at once, MES and MNQ together.</span>
          </label>
          <label><span className={label}>Close positions by (Chicago)</span>
            <input name="close_by" type="time" defaultValue={v("close_by")} className={input} />
            <span className={hint}>Empty if holding overnight is allowed.</span>
          </label>
          <Money name="fee_per_contract" title="Fees per contract" value={v("fee_per_contract")} help="Round-trip commission and fees for one micro. From your broker or firm statement." />
        </fieldset>

        <fieldset className="grid gap-4 border-t border-line pt-5 md:grid-cols-4">
          <legend className="mb-3 font-display text-[10px] uppercase tracking-[0.18em] text-ice">Payouts, once funded</legend>
          <label><span className={label}>Profitable days needed</span>
            <input name="payout_days" inputMode="numeric" defaultValue={v("payout_days")} className={input} placeholder="e.g. 5" />
          </label>
          <Money name="payout_day_min" title="Each day at least" value={v("payout_day_min")} />
          <Money name="payout_buffer" title="Buffer left in account" value={v("payout_buffer")} />
          <Money name="payout_max" title="Max per payout" value={v("payout_max")} />
        </fieldset>
      </div>

      <div className="flex items-center gap-4">
        <button disabled={pending} className={button}>{pending ? "Saving…" : account ? "Save account" : "Add account"}</button>
        {onCancel && <button type="button" onClick={onCancel} className="text-sm text-subtle hover:text-fg">Cancel</button>}
      </div>
    </form>
  );
}

function Money({ name, title, value, help }: { name: string; title: string; value: string; help?: string }) {
  return (
    <label><span className={label}>{title}</span>
      <div className="relative">
        <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-subtle">$</span>
        <input name={name} inputMode="decimal" defaultValue={value} className={`${input} pl-7`} />
      </div>
      {help && <span className={hint}>{help}</span>}
    </label>
  );
}

/** The account's title block, with an Edit button that swaps in the form. */
export function AccountHeader({ account, children }: { account: AccountRow; children?: React.ReactNode }) {
  const [editing, setEditing] = useState(false);
  if (editing) {
    return (
      <section className="border border-line bg-glass p-5">
        <AccountForm account={account} onSaved={() => setEditing(false)} onCancel={() => setEditing(false)} />
      </section>
    );
  }
  const phase = PHASES.find((p) => p.value === account.phase)?.label ?? "Personal";
  return (
    <section className="flex flex-wrap items-start justify-between gap-4">
      <div>
        <h1 className="text-2xl font-bold tracking-wider">{account.name}</h1>
        <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
          <span className={`border px-2 py-0.5 font-display text-[9px] uppercase tracking-[0.18em] ${account.phase === "personal" ? "border-line-strong text-subtle" : "border-ice/60 text-ice-light"}`}>{phase}</span>
          {account.firm && <span>{account.firm}</span>}
          {account.platform && <span>{account.platform}</span>}
        </p>
        {children}
      </div>
      <button onClick={() => setEditing(true)} className="border border-ice/60 px-3 py-1.5 font-display text-[10px] uppercase tracking-widest text-ice-light hover:bg-ice hover:text-fg">Edit rules</button>
    </section>
  );
}

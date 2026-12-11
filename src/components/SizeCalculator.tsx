"use client";

import { useState } from "react";
import { INSTRUMENTS, type Instrument } from "@/lib/pnl";
import { sizePosition, usd, type SizeCap } from "@/lib/prop";

export type SizerAccount = {
  id: string;
  name: string;
  maxContracts: number | null;
  /** Dollars above the max-loss level now. */
  room: number | null;
  roomIsFloor: boolean;
  dailyRoom: number | null;
  fee: number | null;
  failed: boolean;
  balance: number | null;
};

const input = "w-full border border-line-strong bg-ink px-3 py-2 text-sm tabular-nums placeholder:text-subtle outline-none focus:border-ice";
const label = "mb-1.5 block font-display text-[10px] font-medium uppercase tracking-[0.18em] text-subtle";
const numOrNull = (s: string) => (s.trim() === "" || !Number.isFinite(Number(s)) ? null : Number(s));
const fmtPrice = (p: number) => p.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Contracts from entry, stop and a risk budget, held under the account's and the playbook's limits. */
export function SizeCalculator({
  accounts,
  budget: playbookBudget,
  playbookDailyRoom,
}: {
  accounts: SizerAccount[];
  budget: number | null;
  playbookDailyRoom: number | null;
}) {
  const firstProp = accounts.find((a) => a.room != null || a.maxContracts != null) ?? accounts[0];
  const [accountId, setAccountId] = useState(firstProp?.id ?? "");
  const [instrument, setInstrument] = useState<Instrument>("MNQ");
  const [entry, setEntry] = useState("");
  const [stop, setStop] = useState("");
  const [budget, setBudget] = useState(playbookBudget != null ? String(playbookBudget) : "");
  const [fee, setFee] = useState(firstProp?.fee != null ? String(firstProp.fee) : "");
  const account = accounts.find((a) => a.id === accountId) ?? null;

  const caps: SizeCap[] = [];
  if (account?.maxContracts != null) caps.push({ label: "Account contract limit", contracts: account.maxContracts });
  if (account?.room != null) caps.push({ label: "Room before max loss", dollars: account.room });
  if (account?.dailyRoom != null) caps.push({ label: "Firm daily loss room", dollars: account.dailyRoom });
  if (playbookDailyRoom != null) caps.push({ label: "Playbook daily loss room", dollars: playbookDailyRoom });

  const touched = entry !== "" || stop !== "";
  const res = sizePosition({ instrument, entry: numOrNull(entry), stop: numOrNull(stop), budget: numOrNull(budget), feePerContract: numOrNull(fee), caps });
  const pv = INSTRUMENTS[instrument].pointValue;
  const feeN = numOrNull(fee) ?? 0;

  return (
    <section className="grid gap-6 border border-line bg-glass p-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <div className="space-y-4">
        <div className="font-display text-[10px] uppercase tracking-[0.18em] text-ice">Size a trade</div>
        <div className="grid grid-cols-2 gap-3">
          <fieldset className="col-span-2">
            <legend className={label}>Contract</legend>
            <div className="flex gap-1.5">
              {(["MNQ", "MES"] as const).map((i) => (
                <button key={i} type="button" onClick={() => setInstrument(i)} aria-pressed={instrument === i}
                  className={`border px-3 py-1.5 text-sm transition-colors ${instrument === i ? "border-ice bg-ice/15 text-fg" : "border-line-strong text-muted hover:text-fg"}`}>
                  {i} <span className="text-subtle">${INSTRUMENTS[i].pointValue}/pt</span>
                </button>
              ))}
            </div>
          </fieldset>
          <label><span className={label}>Entry</span>
            <input value={entry} onChange={(e) => setEntry(e.target.value)} inputMode="decimal" className={input} placeholder="21000.00" />
          </label>
          <label><span className={label}>Stop</span>
            <input value={stop} onChange={(e) => setStop(e.target.value)} inputMode="decimal" className={input} placeholder="20990.00" />
          </label>
          <label><span className={label}>Risk budget</span>
            <input value={budget} onChange={(e) => setBudget(e.target.value)} inputMode="decimal" className={input} placeholder="$ you'll lose if stopped" />
          </label>
          <label><span className={label}>Fees per contract</span>
            <input value={fee} onChange={(e) => setFee(e.target.value)} inputMode="decimal" className={input} placeholder="Round trip, $" />
          </label>
          {accounts.length > 0 && (
            <label className="col-span-2"><span className={label}>Account rules</span>
              <select value={accountId} onChange={(e) => {
                setAccountId(e.target.value);
                const a = accounts.find((x) => x.id === e.target.value);
                if (a?.fee != null) setFee(String(a.fee));
              }} className={input}>
                <option value="">None, budget only</option>
                {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </label>
          )}
        </div>
        <p className="text-xs text-subtle">
          {playbookBudget != null ? <>Budget starts at your playbook&apos;s {usd(playbookBudget)} per trade.</> : <>Tip: set a max risk per trade in your playbook and it fills in here.</>}
        </p>
      </div>

      <div aria-live="polite" className="border-t border-line pt-5 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-6">
        {!res.ok ? (
          <p className={`text-sm ${touched ? "text-loss" : "text-muted"}`}>{touched ? res.error : "Enter an entry and a stop to see your size."}</p>
        ) : (
          <div className="space-y-5">
            <div className="flex flex-wrap items-end gap-x-6 gap-y-2">
              <div>
                <div className="font-display text-[10px] uppercase tracking-[0.18em] text-subtle">{res.side === "long" ? "Long" : "Short"} size</div>
                <div className={`mt-1 font-display text-4xl font-bold tracking-wide ${res.contracts === 0 ? "text-loss" : ""}`}>
                  {res.contracts === 0 ? "Skip it" : <>{res.contracts} <span className="text-xl text-muted">{instrument}</span></>}
                </div>
              </div>
              <div className="pb-1 text-sm text-muted tabular-nums">
                {res.contracts > 0 && <>Risk <span className="text-fg">{usd(res.risk)}</span> · </>}
                {usd(res.perContract)} a contract ({res.stopPoints} pts, {res.ticks} ticks{feeN ? " + fees" : ""})
              </div>
            </div>
            {res.contracts === 0 && (
              <p className="text-sm text-loss">One contract would lose {usd(res.perContract)} at the stop, more than the {res.limitedBy.toLowerCase()} allows. Tighten the stop or pass on the trade.</p>
            )}

            <table className="w-full text-sm tabular-nums">
              <caption className="mb-2 text-left font-display text-[10px] uppercase tracking-[0.18em] text-subtle">Limits</caption>
              <tbody>
                {res.limits.map((l) => {
                  const binding = l.label === res.limitedBy;
                  return (
                    <tr key={l.label} className="border-t border-line">
                      <td className={`py-1.5 ${binding ? "text-fg" : "text-muted"}`}>{l.label}{binding && <span className="ml-2 border border-ice/60 px-1.5 py-px font-display text-[9px] uppercase tracking-[0.15em] text-ice-light">Sets size</span>}</td>
                      <td className={`py-1.5 text-right ${binding ? "text-fg" : "text-muted"}`}>up to {l.contracts}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            {res.contracts > 0 && (
              <table className="w-full text-sm tabular-nums">
                <caption className="mb-2 text-left font-display text-[10px] uppercase tracking-[0.18em] text-subtle">Targets</caption>
                <tbody>
                  {res.targets.map((t) => (
                    <tr key={t.r} className="border-t border-line">
                      <td className="py-1.5 text-muted">{t.r}R</td>
                      <td className="py-1.5">{fmtPrice(t.price)}</td>
                      <td className="py-1.5 text-right text-gain">+{usd(t.r * res.stopPoints * pv * res.contracts - feeN * res.contracts)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {account && res.contracts > 0 && account.balance != null && (
              <p className="text-sm text-muted">
                If the stop fills, {account.name} drops to <span className="text-fg tabular-nums">{usd(account.balance - res.risk)}</span>
                {account.room != null && <>, <span className="text-fg tabular-nums">{usd(account.room - res.risk)}</span> above its max-loss level</>}.
              </p>
            )}
            {account?.roomIsFloor && (
              <p className="border-l-2 border-ice/60 pl-3 text-xs text-subtle">
                This account&apos;s max loss trails open profit, which the journal can&apos;t see. The room shown is the most you could have, so leave a margin.
              </p>
            )}
            {account?.failed && <p className="text-sm text-loss">The trades logged to this account already break its max loss.</p>}
          </div>
        )}
      </div>
    </section>
  );
}

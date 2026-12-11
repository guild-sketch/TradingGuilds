"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { importTrades, type ImportState } from "@/app/journal/import/actions";
import { parseNinjaTraderCsv, type ImportResult } from "@/lib/ninjatrader";
import { computeTrade } from "@/lib/pnl";
import { money } from "@/lib/trades";

const ZONES = ["America/Phoenix", "America/Chicago", "America/New_York", "America/Los_Angeles", "UTC"];

export function ImportForm({ accounts = [] }: { accounts?: { id: string; name: string }[] }) {
  const [state, action, pending] = useActionState<ImportState, FormData>(importTrades, null);
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? "");
  const [zone, setZone] = useState(() => Intl.DateTimeFormat().resolvedOptions().timeZone);
  const [text, setText] = useState<string | null>(null);
  const [fileName, setFileName] = useState("");

  const result: ImportResult | null = text ? parseNinjaTraderCsv(text, zone) : null;
  const zones = ZONES.includes(zone) ? ZONES : [zone, ...ZONES];

  return (
    <div className="space-y-6">
      <ol className="list-decimal space-y-1 pl-5 text-sm text-muted">
        <li>In NinjaTrader, open <b>New → Trade Performance</b>, pick the account and dates, and click <b>Generate</b>.</li>
        <li>Open the <b>Trades</b> tab, right-click the grid, and choose <b>Export</b> to save a CSV.</li>
        <li>Choose the file below. Nothing is saved until you confirm.</li>
      </ol>

      <div className="flex flex-wrap items-end gap-4">
        <label className="block">
          <span className="mb-1 block text-xs uppercase text-muted">CSV file</span>
          <input type="file" accept=".csv,text/csv" className="text-sm"
            onChange={async (e) => { const f = e.target.files?.[0]; if (f) { setFileName(f.name); setText(await f.text()); } }} />
        </label>
        {accounts.length > 1 && (
          <label className="block">
            <span className="mb-1 block text-xs uppercase text-muted">Into account</span>
            <select value={accountId} onChange={(e) => setAccountId(e.target.value)} className="rounded-sm border border-line-strong bg-ink px-3 py-2 text-sm">
              {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </label>
        )}
        <label className="block">
          <span className="mb-1 block text-xs uppercase text-muted">Times in the file are in</span>
          <select value={zone} onChange={(e) => setZone(e.target.value)} className="rounded-sm border border-line-strong bg-ink px-3 py-2 text-sm">
            {zones.map((z) => <option key={z}>{z}</option>)}
          </select>
        </label>
      </div>
      <p className="text-xs text-subtle">NinjaTrader shows times in the zone set under Tools → Options → General. Check it matches.</p>

      {result && (
        <div className="space-y-4">
          <p className="text-sm">
            <b>{fileName}</b>: {result.trades.length} trades ready
            {result.skipped.length > 0 && `, ${result.skipped.length} rows skipped`}.
          </p>
          {result.warnings.map((w) => <p key={w} className="rounded-sm border border-amber-800 bg-amber-950/50 p-2 text-sm text-amber-300">{w}</p>)}
          {result.skipped.length > 0 && (
            <details className="text-sm text-muted">
              <summary className="cursor-pointer">Skipped rows</summary>
              <ul className="mt-2 space-y-1">{result.skipped.map((s) => <li key={s.line}>Line {s.line}: {s.reason}</li>)}</ul>
            </details>
          )}
          {result.trades.length > 0 && (
            <div className="max-h-96 overflow-auto rounded-sm border border-line">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-ink text-left font-display text-[10px] uppercase tracking-[0.15em] text-subtle">
                  <tr><th className="px-3 py-2">Entry</th><th className="px-3 py-2">Contract</th><th className="px-3 py-2">Side</th><th className="px-3 py-2 text-right">Size</th><th className="px-3 py-2 text-right">Exits</th><th className="px-3 py-2 text-right">Net</th><th className="px-3 py-2 text-right">NT profit</th></tr>
                </thead>
                <tbody>
                  {result.trades.map((t) => {
                    const r = computeTrade({ instrument: t.instrument, direction: t.direction, contracts: t.contracts, entryPrice: t.entry_price, fees: t.fees }, t.exits.map((e) => ({ price: e.exit_price, contracts: e.contracts })));
                    return (
                      <tr key={t.external_key} className="border-t border-line">
                        <td className="px-3 py-1.5">{new Date(t.entry_time).toLocaleString([], { dateStyle: "short", timeStyle: "short" })}</td>
                        <td className="px-3 py-1.5">{t.instrument}</td>
                        <td className="px-3 py-1.5 capitalize">{t.direction}</td>
                        <td className="px-3 py-1.5 text-right">{t.contracts}</td>
                        <td className="px-3 py-1.5 text-right">{t.exits.length}</td>
                        <td className={`px-3 py-1.5 text-right ${r.netPnl >= 0 ? "text-gain" : "text-loss"}`}>{money(r.netPnl)}</td>
                        <td className="px-3 py-1.5 text-right text-subtle">{t.ntProfit != null ? money(t.ntProfit) : "—"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {result.trades.length > 0 && (
            <form action={action}>
              <input type="hidden" name="trades" value={JSON.stringify(result.trades)} />
              <input type="hidden" name="account_id" value={accountId} />
              <button disabled={pending} className="rounded-sm bg-ice px-6 py-2.5 font-display text-xs font-semibold uppercase tracking-widest hover:bg-ice-light disabled:opacity-50">
                {pending ? "Importing…" : `Import ${result.trades.length} trades`}
              </button>
            </form>
          )}
        </div>
      )}

      {state && (
        <div className="rounded-sm border border-line bg-glass p-3 text-sm">
          <p>Imported {state.imported} trades{state.duplicates ? `, skipped ${state.duplicates} already in your journal` : ""}. <Link href="/journal" className="text-ice-light hover:text-fg">View journal</Link></p>
          {state.errors.map((e) => <p key={e} className="text-loss">{e}</p>)}
        </div>
      )}
    </div>
  );
}

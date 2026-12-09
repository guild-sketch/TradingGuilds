import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { deleteBarSet } from "@/app/backtest/actions";
import { BarUpload } from "@/components/BarUpload";
import { Nav } from "@/components/Nav";
import type { BarSetRow } from "@/lib/backtest";
import { createClient } from "@/lib/supabase/server";
import { fmtDateTime } from "@/lib/time";

export const metadata: Metadata = { title: "Market data · Trading Guild" };

export default function MarketDataPage() {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 p-6">
      <Suspense fallback={<p className="text-subtle">Loading…</p>}>
        <MarketData />
      </Suspense>
    </main>
  );
}

const day = (iso: string) => fmtDateTime(iso, { month: "short", day: "numeric", year: "numeric" });

async function MarketData() {
  const supabase = await createClient();
  const [{ data: claims }, { data }] = await Promise.all([
    supabase.auth.getClaims(),
    supabase.from("bar_sets").select("*").order("first_bar", { ascending: false }),
  ]);
  const sets = (data ?? []) as BarSetRow[];

  return (
    <>
      <Nav email={claims?.claims?.email as string | undefined} />
      <Link href="/backtest" className="mb-4 inline-block text-sm text-subtle hover:text-fg">← Backtest</Link>
      <div className="mb-8 max-w-3xl">
        <h1 className="text-3xl font-bold tracking-wider">Market data</h1>
        <p className="mt-2 text-muted">
          Minute bars for the replay, exported from NinjaTrader. They&apos;re stored privately in your own database, since the
          data comes from your feed and is for your use only.
        </p>
      </div>

      <div className="grid gap-8 lg:grid-cols-[1fr_22rem]">
        <section className="space-y-4">
          <h2 className="flex items-center gap-3 text-sm font-semibold tracking-[0.15em] before:h-3 before:w-0.5 before:bg-ice">Add bars</h2>
          <BarUpload />
        </section>
        <aside className="border border-line bg-glass p-5 text-sm">
          <div className="mb-3 font-display text-[10px] uppercase tracking-[0.18em] text-ice">Exporting from NinjaTrader 8</div>
          <ol className="list-decimal space-y-2 pl-4 text-muted">
            <li>Control Center → <b className="font-medium text-fg">Tools → Historical Data</b>.</li>
            <li>If the dates aren&apos;t on your computer yet, use the <b className="font-medium text-fg">Download</b> section first.</li>
            <li>In <b className="font-medium text-fg">Export</b>, choose the contract (the front month for your dates), interval <b className="font-medium text-fg">Minute</b>, type <b className="font-medium text-fg">Last</b>, and the date range.</li>
            <li>Press Export and save the .txt file, then choose it here.</li>
          </ol>
          <p className="mt-3 text-xs text-subtle">NinjaTrader writes times in UTC with end-of-bar stamps; the replay converts them. One file per contract month keeps rollovers clean.</p>
        </aside>
      </div>

      <section className="mt-10">
        <h2 className="mb-3 flex items-center gap-3 text-sm font-semibold tracking-[0.15em] before:h-3 before:w-0.5 before:bg-ice">Saved</h2>
        {sets.length === 0 ? (
          <p className="text-muted">Nothing saved yet.</p>
        ) : (
          <div className="overflow-x-auto border border-line">
            <table className="w-full text-sm tabular-nums">
              <thead className="bg-glass text-left font-display text-[10px] uppercase tracking-[0.15em] text-subtle">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Name</th>
                  <th className="px-3 py-2.5 font-medium">Contract</th>
                  <th className="px-3 py-2.5 font-medium">Dates</th>
                  <th className="px-3 py-2.5 text-right font-medium">Bars</th>
                  <th className="px-4 py-2.5" />
                </tr>
              </thead>
              <tbody>
                {sets.map((s) => (
                  <tr key={s.id} className="border-t border-line">
                    <td className="px-4 py-2.5">{s.label}</td>
                    <td className="px-3 py-2.5 text-muted">{s.instrument}</td>
                    <td className="px-3 py-2.5 text-muted">{day(s.first_bar)} – {day(s.last_bar)}</td>
                    <td className="px-3 py-2.5 text-right text-muted">{s.bar_count.toLocaleString()}</td>
                    <td className="px-4 py-2.5 text-right">
                      <form action={deleteBarSet}>
                        <input type="hidden" name="id" value={s.id} />
                        <button className="text-xs text-subtle hover:text-loss">Delete</button>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}

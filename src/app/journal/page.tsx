import Link from "next/link";
import { Suspense } from "react";
import { Nav } from "@/components/Nav";
import { createClient } from "@/lib/supabase/server";
import { money, resultFor, type TradeRow } from "@/lib/trades";
import { TRADE_SELECT } from "@/lib/journal-data";
import { dayBoundary, fmtDateTime } from "@/lib/time";

type Filters = { instrument?: string; direction?: string; outcome?: string; kind?: string; setup?: string; from?: string; to?: string };

export default function JournalPage({ searchParams }: PageProps<"/journal">) {
  return (
    <main className="mx-auto w-full max-w-5xl flex-1 p-6">
      <Suspense fallback={<p className="text-subtle">Loading…</p>}>
        <JournalBody searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

const tool = "border border-line-strong px-3 py-1.5 font-display text-[10px] uppercase tracking-widest text-muted transition-colors hover:border-ice hover:text-fg";
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined;

async function JournalBody({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const f: Filters = {
    instrument: one(sp.instrument), direction: one(sp.direction), outcome: one(sp.outcome),
    kind: one(sp.kind) ?? "live", setup: one(sp.setup), from: one(sp.from), to: one(sp.to),
  };
  const supabase = await createClient();
  let q = supabase.from("trades").select(TRADE_SELECT).order("entry_time", { ascending: false }).limit(500);
  if (f.instrument === "MES" || f.instrument === "MNQ") q = q.eq("instrument", f.instrument);
  if (f.direction === "long" || f.direction === "short") q = q.eq("direction", f.direction);
  if (f.kind === "live") q = q.eq("is_backtest", false);
  if (f.kind === "backtest") q = q.eq("is_backtest", true);
  if (f.setup) q = q.eq("timeframe_pair", f.setup);
  if (f.from && /^\d{4}-\d{2}-\d{2}$/.test(f.from)) q = q.gte("entry_time", dayBoundary(f.from, "start")!);
  if (f.to && /^\d{4}-\d{2}-\d{2}$/.test(f.to)) q = q.lte("entry_time", dayBoundary(f.to, "end")!);

  const [{ data: claims }, { data }, { data: setupRows }] = await Promise.all([
    supabase.auth.getClaims(),
    q,
    supabase.from("trades").select("timeframe_pair").not("timeframe_pair", "is", null).limit(1000),
  ]);
  const setups = [...new Set((setupRows ?? []).map((r) => r.timeframe_pair as string))].sort();
  let trades = ((data ?? []) as TradeRow[]).map((t) => ({ t, r: resultFor(t) }));
  if (f.outcome === "win") trades = trades.filter(({ r }) => r.status !== "open" && r.netPnl > 0);
  if (f.outcome === "loss") trades = trades.filter(({ r }) => r.status !== "open" && r.netPnl <= 0);
  const live = trades;
  const closed = live.filter(({ r }) => r.status === "closed");
  const net = closed.reduce((s, { r }) => s + r.netPnl, 0);
  const wins = closed.filter(({ r }) => r.netPnl > 0).length;
  const rs = closed.map(({ r }) => r.rMultiple).filter((x): x is number => x != null);
  const avgR = rs.length ? rs.reduce((a, b) => a + b, 0) / rs.length : null;

  return (
    <>
      <Nav email={claims?.claims?.email as string | undefined} />
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-3xl font-bold tracking-wider">Journal</h1>
        <div className="flex gap-2">
          <Link href="/journal/import" className={tool}>Import CSV</Link>
          {/* A plain link: this is a file download from a route handler, not a page. */}
          <a href="/journal/export" download className={tool}>Export CSV</a>
        </div>
      </div>
      <div className="mb-6 grid grid-cols-2 gap-4 md:grid-cols-4">
        <Stat title={f.kind === "backtest" ? "Net P&L (backtest)" : f.kind === "all" ? "Net P&L (all)" : "Net P&L (live)"} value={money(net)} tone={net >= 0 ? "pos" : "neg"} />
        <Stat title="Closed trades" value={String(closed.length)} />
        <Stat title="Win rate" value={closed.length ? `${Math.round((wins / closed.length) * 100)}%` : "—"} />
        <Stat title="Average R" value={avgR != null ? avgR.toFixed(2) : "—"} />
      </div>

      <FilterBar f={f} setups={setups} />

      {trades.length === 0 ? (
        <p className="text-muted">No trades match. <Link href="/journal/new" className="text-ice-light hover:text-fg">Log your first one.</Link></p>
      ) : (
        <div className="overflow-x-auto rounded-sm border border-line">
          <table className="w-full text-sm">
            <thead className="bg-glass text-left font-display text-[10px] uppercase tracking-[0.15em] text-subtle">
              <tr>
                <th className="px-3 py-2">Date</th><th className="px-3 py-2">Contract</th><th className="px-3 py-2">Side</th>
                <th className="px-3 py-2 text-right">Size</th><th className="px-3 py-2">Setup</th>
                <th className="px-3 py-2 text-right">R</th><th className="px-3 py-2 text-right">Net</th><th className="px-3 py-2">Plan</th>
              </tr>
            </thead>
            <tbody>
              {trades.map(({ t, r }) => (
                <tr key={t.id} className="border-t border-line hover:bg-glass">
                  <td className="px-3 py-2">
                    <Link href={`/journal/${t.id}`} className="hover:underline">{fmtDateTime(t.entry_time)}</Link>
                    {t.is_backtest && <span className="ml-2 rounded bg-white/10 px-1.5 text-xs text-muted">backtest</span>}
                  </td>
                  <td className="px-3 py-2">{t.instrument}</td>
                  <td className={`px-3 py-2 capitalize ${t.direction === "long" ? "text-gain" : "text-loss"}`}>{t.direction}</td>
                  <td className="px-3 py-2 text-right">{t.contracts}</td>
                  <td className="px-3 py-2 text-muted">{[t.timeframe_pair, t.entry_candle].filter(Boolean).join(" · ") || "—"}</td>
                  <td className="px-3 py-2 text-right">{r.rMultiple ?? "—"}</td>
                  <td className={`px-3 py-2 text-right ${r.status === "open" ? "text-subtle" : r.netPnl >= 0 ? "text-gain" : "text-loss"}`}>
                    {r.status === "open" ? "open" : money(r.netPnl)}{r.status === "partial" ? "*" : ""}
                  </td>
                  <td className="px-3 py-2">{t.followed_plan == null ? "—" : t.followed_plan ? "✓" : "✗"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

function Stat({ title, value, tone }: { title: string; value: string; tone?: "pos" | "neg" }) {
  return (
    <div className="rounded-sm border border-line bg-glass p-4">
      <div className="font-display text-[10px] uppercase tracking-[0.18em] text-subtle">{title}</div>
      <div className={`mt-2 font-display text-2xl font-semibold tracking-wide ${tone === "pos" ? "text-gain" : tone === "neg" ? "text-loss" : ""}`}>{value}</div>
    </div>
  );
}

function FilterBar({ f, setups }: { f: Filters; setups: string[] }) {
  const sel = "rounded-sm border border-line-strong bg-ink px-2 py-1.5 text-sm";
  return (
    <form className="mb-4 flex flex-wrap items-end gap-2" method="get">
      <select name="kind" defaultValue={f.kind} className={sel}>
        <option value="live">Live</option><option value="backtest">Backtest</option><option value="all">All</option>
      </select>
      <select name="instrument" defaultValue={f.instrument ?? ""} className={sel}>
        <option value="">Both contracts</option><option>MES</option><option>MNQ</option>
      </select>
      <select name="direction" defaultValue={f.direction ?? ""} className={sel}>
        <option value="">Long & short</option><option value="long">Long</option><option value="short">Short</option>
      </select>
      <select name="outcome" defaultValue={f.outcome ?? ""} className={sel}>
        <option value="">Wins & losses</option><option value="win">Wins</option><option value="loss">Losses</option>
      </select>
      <select name="setup" defaultValue={f.setup ?? ""} className={sel}>
        <option value="">Any timeframe pair</option>{setups.map((s) => <option key={s}>{s}</option>)}
      </select>
      <input type="date" name="from" defaultValue={f.from} className={sel} aria-label="From date" />
      <input type="date" name="to" defaultValue={f.to} className={sel} aria-label="To date" />
      <button className="rounded-sm border border-line-strong px-3 py-1.5 text-sm hover:bg-white/5">Filter</button>
      <Link href="/journal" className="px-2 py-1.5 text-sm text-subtle hover:text-fg">Clear</Link>
    </form>
  );
}

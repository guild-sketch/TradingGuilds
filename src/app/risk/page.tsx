import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AccountForm } from "@/components/AccountForm";
import { Nav } from "@/components/Nav";
import { SizeCalculator, type SizerAccount } from "@/components/SizeCalculator";
import { dayKey } from "@/lib/calendar";
import { TRADE_SELECT } from "@/lib/journal-data";
import { accountStatus, ledger, normalizeAccount, PHASES, usd, type AccountRow, type AccountStatus } from "@/lib/prop";
import { createClient } from "@/lib/supabase/server";
import { APP_TIMEZONE } from "@/lib/time";
import type { TradeRow } from "@/lib/trades";

export const metadata: Metadata = { title: "Risk · Trading Guild" };

export default function RiskPage() {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 p-6">
      <Suspense fallback={<p className="text-subtle">Loading…</p>}>
        <Risk />
      </Suspense>
    </main>
  );
}

async function Risk() {
  const supabase = await createClient(); // also marks this render as per-request, so "today" is fresh
  const [{ data: claims }, { data: accountData }, { data: tradeData }, { data: playbook }] = await Promise.all([
    supabase.auth.getClaims(),
    supabase.from("accounts").select("*").order("created_at"),
    supabase.from("trades").select(TRADE_SELECT).eq("is_backtest", false).order("entry_time").limit(5000),
    supabase.from("playbooks").select("max_risk_per_trade, max_daily_loss").maybeSingle(),
  ]);
  const now = new Date().toISOString();
  const accounts = (accountData ?? []).map((a) => normalizeAccount(a));
  const trades = (tradeData ?? []) as TradeRow[];
  const rows = accounts.map((a) => ({ a, s: accountStatus(a, trades.filter((t) => t.account_id === a.id), now) }));

  // The playbook's daily loss counts every live trade booked today, Arizona time, as the daily review does.
  const today = dayKey(now, APP_TIMEZONE);
  const todayPnl = ledger(trades).filter((e) => dayKey(e.time, APP_TIMEZONE) === today).reduce((s, e) => s + e.pnl, 0);
  const maxDaily = playbook?.max_daily_loss != null ? Number(playbook.max_daily_loss) : null;
  const maxRisk = playbook?.max_risk_per_trade != null ? Number(playbook.max_risk_per_trade) : null;

  const sizer: SizerAccount[] = rows.map(({ a, s }) => ({
    id: a.id,
    name: a.name,
    maxContracts: a.max_contracts,
    room: s?.room ?? null,
    roomIsFloor: s?.levelIsFloor ?? false,
    dailyRoom: s?.today.dailyRoom ?? null,
    fee: a.fee_per_contract,
    failed: !!s?.failed,
    balance: s?.balance ?? null,
  }));

  return (
    <>
      <Nav email={claims?.claims?.email as string | undefined} />
      <div className="mb-8 max-w-3xl">
        <h1 className="text-3xl font-bold tracking-wider">Risk</h1>
        <p className="mt-2 text-muted">
          Size every trade from your stop, and see how much room each account has before it breaks a rule. Live trades
          only: backtests never count here.
        </p>
      </div>

      <SizeCalculator accounts={sizer} budget={maxRisk} playbookDailyRoom={maxDaily == null ? null : Math.round((maxDaily + todayPnl) * 100) / 100} />
      {(maxRisk == null || maxDaily == null) && (
        <p className="mt-3 text-sm text-muted">
          Your playbook has no {maxRisk == null && maxDaily == null ? "risk limits" : maxRisk == null ? "max risk per trade" : "max daily loss"} yet.{" "}
          <Link href="/playbook" className="text-ice-light hover:text-fg">Set them in the playbook</Link> and the calculator holds you to them.
        </p>
      )}

      <div className="mt-12 mb-4 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-wider">Accounts</h2>
          <p className="mt-1 text-sm text-muted">A trade counts toward the account you pick on the trade form or at import.</p>
        </div>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        {rows.map(({ a, s }) => <AccountCard key={a.id} a={a} s={s} />)}
      </div>

      <details className="group mt-6 border border-line bg-glass">
        <summary className="cursor-pointer list-none px-5 py-4 font-display text-[11px] uppercase tracking-[0.18em] text-ice-light hover:text-fg">
          <span className="group-open:hidden">+ Add an account</span><span className="hidden group-open:inline">Add an account</span>
        </summary>
        <div className="border-t border-line p-5"><AccountForm /></div>
      </details>
    </>
  );
}

function AccountCard({ a, s }: { a: AccountRow; s: AccountStatus | null }) {
  const phase = PHASES.find((p) => p.value === a.phase)?.label ?? "Personal";
  const breaks = s?.flags.filter((f) => f.kind === "break").length ?? 0;
  const roomShare = s?.room != null && a.max_loss ? Math.max(0, Math.min(1, s.room / a.max_loss)) : null;
  const status = !s ? null : s.failed ? { text: "Max loss hit", tone: "text-loss border-loss/60" } : s.passed ? { text: "Target met", tone: "text-gain border-gain/60" } : null;

  return (
    <Link href={`/risk/${a.id}`} className="block border border-line bg-glass p-5 transition-colors hover:border-ice/60">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="font-semibold">{a.name}</div>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted">
            <span className="border border-line-strong px-1.5 py-px font-display text-[9px] uppercase tracking-[0.15em] text-subtle">{phase}</span>
            {a.firm && <span>{a.firm}</span>}
          </div>
        </div>
        {status && <span className={`border px-2 py-0.5 font-display text-[9px] uppercase tracking-[0.18em] ${status.tone}`}>{status.text}</span>}
      </div>

      {!s ? (
        <p className="mt-4 text-sm text-muted">No starting balance yet. Open the account and add one to track it.</p>
      ) : (
        <div className="mt-4 space-y-3 text-sm tabular-nums">
          <div className="flex items-baseline gap-3">
            <span className="font-display text-2xl font-semibold tracking-wide">{usd(s.balance)}</span>
            <span className={s.profit > 0 ? "text-gain" : s.profit < 0 ? "text-loss" : "text-muted"}>{s.profit >= 0 ? "+" : ""}{usd(s.profit)}</span>
          </div>
          {roomShare != null && (
            <Meter label="Room to max loss" value={`${usd(Math.max(0, s.room!))}${s.levelIsFloor ? " at most" : ""}`} share={roomShare} tone={roomShare < 0.25 ? "loss" : "ice"} />
          )}
          {s.target && <Meter label="Profit target" value={`${Math.round(s.target.progress * 100)}% of ${usd(s.target.amount)}`} share={s.target.progress} tone="ice" />}
          {s.payout && <Meter label="Payout days" value={`${Math.min(s.payout.qualifying, s.payout.need)} of ${s.payout.need}`} share={Math.min(1, s.payout.qualifying / s.payout.need)} tone="ice" />}
          {(s.consistency?.share != null || breaks > 0) && (
            <p className="text-xs text-muted">
              {s.consistency?.share != null && <>Best day {Math.round(s.consistency.share * 100)}% of profit (limit {s.consistency.pct}%). </>}
              {breaks > 0 && <span className="text-loss">{breaks} rule {breaks === 1 ? "break" : "breaks"}.</span>}
            </p>
          )}
        </div>
      )}
    </Link>
  );
}

function Meter({ label, value, share, tone }: { label: string; value: string; share: number; tone: "ice" | "loss" }) {
  return (
    <div>
      <div className="mb-1 flex justify-between text-xs"><span className="text-subtle">{label}</span><span className={tone === "loss" ? "text-loss" : "text-muted"}>{value}</span></div>
      <div className="h-1.5 bg-white/[0.06]" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(share * 100)}>
        <div className={`h-full ${tone === "loss" ? "bg-loss" : "bg-ice"}`} style={{ width: `${share * 100}%` }} />
      </div>
    </div>
  );
}

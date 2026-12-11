import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Fragment, Suspense } from "react";
import { deleteAccount } from "@/app/risk/actions";
import { AccountHeader } from "@/components/AccountForm";
import { AccountChart } from "@/components/charts/AccountChart";
import { Nav } from "@/components/Nav";
import { TRADE_SELECT } from "@/lib/journal-data";
import { accountStatus, DRAWDOWN_TYPES, fmtClock, normalizeAccount, PRESET_NOTES, usd, type AccountRow, type AccountStatus } from "@/lib/prop";
import { createClient } from "@/lib/supabase/server";
import { fmtDateTime } from "@/lib/time";
import type { TradeRow } from "@/lib/trades";

export const metadata: Metadata = { title: "Account · Trading Guild" };

export default function AccountPage({ params }: PageProps<"/risk/[id]">) {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 p-6">
      <Suspense fallback={<p className="text-subtle">Loading…</p>}>
        <Account params={params} />
      </Suspense>
    </main>
  );
}

const fmtDay = (ymd: string) => fmtDateTime(ymd + "T12:00:00Z", { weekday: "short", month: "short", day: "numeric", year: "numeric" });
const pct = (n: number) => `${Math.round(n * 100)}%`;

async function Account({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await createClient();
  const [{ data: claims }, { data: raw }, { data: tradeData }, { count }] = await Promise.all([
    supabase.auth.getClaims(),
    supabase.from("accounts").select("*").eq("id", id).maybeSingle(),
    supabase.from("trades").select(TRADE_SELECT).eq("account_id", id).eq("is_backtest", false).order("entry_time").limit(5000),
    supabase.from("accounts").select("id", { count: "exact", head: true }),
  ]);
  if (!raw) notFound();
  const a = normalizeAccount(raw);
  const trades = (tradeData ?? []) as TradeRow[];
  const s = accountStatus(a, trades, new Date().toISOString());

  return (
    <>
      <Nav email={claims?.claims?.email as string | undefined} />
      <p className="mb-4 text-sm"><Link href="/risk" className="text-subtle hover:text-fg">← Risk</Link></p>
      <AccountHeader account={a}>
        <p className="mt-2 text-sm text-muted">{trades.length} live {trades.length === 1 ? "trade" : "trades"} logged to this account.</p>
      </AccountHeader>

      {!s ? (
        <p className="mt-8 border border-line bg-glass p-5 text-muted">Add a starting balance with Edit rules, and this page tracks the account against its rules.</p>
      ) : (
        <div className="mt-8 space-y-8">
          <Verdict a={a} s={s} />
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat title="Balance" value={usd(s.balance)} tone={s.profit > 0 ? "pos" : s.profit < 0 ? "neg" : undefined}
              sub={`${s.profit >= 0 ? "+" : ""}${usd(s.profit)} from ${usd(s.start)}`} />
            {s.level != null ? (
              <Stat title="Room to max loss" value={`${usd(Math.max(0, s.room!))}`} tone={s.room! <= 0 ? "neg" : undefined}
                sub={`Level ${usd(s.level)}${s.locked ? ", locked at the start" : ""}${s.levelIsFloor ? ". At most: open profit can raise it" : ""}`} />
            ) : <Stat title="Room to max loss" value="No max loss" sub="Add one with Edit rules." />}
            {s.target ? (
              <Stat title="Profit target" value={pct(s.target.progress)} sub={s.target.remaining > 0 ? `${usd(s.target.remaining)} to go${s.target.effective > s.target.amount ? ", consistency included" : ""}` : "Reached"} />
            ) : s.payout ? (
              <Stat title="Payout" value={`${Math.min(s.payout.qualifying, s.payout.need)} of ${s.payout.need} days`}
                sub={`Days of ${usd(s.payout.dayMin)}+. Up to ${usd(s.payout.available)} above the buffer.`} />
            ) : <Stat title="Profit target" value="None" sub="Funded and personal accounts have none." />}
            {s.consistency ? (
              <Stat title="Best day" value={s.consistency.share == null ? "—" : pct(s.consistency.share)} tone={s.consistency.ok ? undefined : "neg"}
                sub={s.bestDay ? `${usd(s.bestDay.pnl)} of profit; limit ${s.consistency.pct}%${s.consistency.needed > 0 ? `. Needs ${usd(s.consistency.needed)} more profit` : ""}` : `No winning day yet. Limit ${s.consistency.pct}%.`} />
            ) : <Stat title="Best day" value={s.bestDay ? usd(s.bestDay.pnl) : "—"} sub="No consistency rule." />}
          </div>

          <AccountChart start={s.start} target={a.profit_target != null && a.phase !== "funded" ? s.start + a.profit_target : null}
            points={s.points.map((p, i) => ({ n: i, label: i ? fmtDateTime(p.time, { month: "short", day: "numeric" }) : "Start", balance: p.balance, level: p.level }))} />

          <Flags s={s} trades={trades} />
          <Days s={s} />
        </div>
      )}

      <Rules a={a} />

      {(count ?? 0) > 1 && (
        <details className="mt-10 max-w-xl border border-loss/30">
          <summary className="cursor-pointer px-4 py-3 text-sm text-loss/90 hover:text-loss">Delete this account</summary>
          <form action={deleteAccount} className="space-y-3 border-t border-loss/30 p-4 text-sm text-muted">
            <input type="hidden" name="id" value={a.id} />
            <p>The account and its rules go. Its {trades.length} {trades.length === 1 ? "trade stays" : "trades stay"} in your journal with no account.</p>
            <button className="border border-loss/60 px-4 py-1.5 font-display text-[10px] uppercase tracking-widest text-loss hover:bg-loss hover:text-fg">Delete account</button>
          </form>
        </details>
      )}
    </>
  );
}

function Verdict({ a, s }: { a: AccountRow; s: AccountStatus }) {
  const open = s.flags.some((f) => f.rule === "open_trade");
  let tone = "border-ice/60";
  let title: string;
  let body: string;
  if (s.failed) {
    tone = "border-loss/60";
    title = "Max loss hit";
    body = `On ${fmtDateTime(s.failed.time, { dateStyle: "medium" })} the balance reached ${usd(s.failed.balance)}, at or below the level of ${usd(s.failed.level!)}. On a real ${a.firm ?? "prop"} account, that ends the account.`;
  } else if (s.passed) {
    tone = "border-gain/60";
    title = "Target met";
    body = "Profit is past the target, the consistency rule holds, and the max loss was never touched. Check the firm's dashboard for any other conditions before you count it as passed.";
  } else if (s.level != null) {
    title = `${usd(Math.max(0, s.room!))} of room`;
    body = s.levelIsFloor
      ? "That's the most it can be. This max loss follows your highest intraday equity, open profit included, and the journal only sees closed trades. Size as if the room were smaller."
      : s.locked
        ? "The max loss has stopped trailing at the starting balance, so this is exact: the account fails if the balance falls back to where it started."
        : "That's how far the balance can fall before the account fails.";
  } else {
    title = "No max loss set";
    body = "This account has no loss rule, so nothing here can fail it.";
  }
  return (
    <section className={`border-l-2 ${tone} bg-glass px-5 py-4`}>
      <div className="font-display text-sm font-semibold uppercase tracking-[0.15em]">{title}</div>
      <p className="mt-1 max-w-3xl text-sm text-muted">{body}{open && " A trade is still open in the journal, so the balance is incomplete."}</p>
    </section>
  );
}

function Flags({ s, trades }: { s: AccountStatus; trades: TradeRow[] }) {
  const byId = new Map(trades.map((t) => [t.id, t]));
  return (
    <section>
      <h2 className="mb-3 font-display text-[11px] uppercase tracking-[0.18em] text-ice">Rule checks</h2>
      {s.flags.length === 0 ? (
        <p className="text-sm text-muted">No rule broken by the trades logged here.</p>
      ) : (
        <ul className="divide-y divide-line border border-line">
          {s.flags.map((f, i) => {
            const t = f.tradeId ? byId.get(f.tradeId) : null;
            return (
              <li key={i} className="flex flex-wrap items-start gap-x-4 gap-y-1 px-4 py-3 text-sm">
                <span className={`mt-0.5 border px-1.5 py-px font-display text-[9px] uppercase tracking-[0.15em] ${f.kind === "break" ? "border-loss/60 text-loss" : "border-line-strong text-subtle"}`}>
                  {f.kind === "break" ? "Break" : "Check"}
                </span>
                <span className="flex-1 text-fg/90">{f.text}</span>
                {t && (
                  <Link href={`/journal/${t.id}`} className="text-ice-light hover:text-fg">
                    {t.direction === "long" ? "Long" : "Short"} {t.contracts} {t.instrument}, {fmtDateTime(t.entry_time)}
                  </Link>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function Days({ s }: { s: AccountStatus }) {
  if (!s.days.length) return null;
  return (
    <section>
      <h2 className="mb-1 font-display text-[11px] uppercase tracking-[0.18em] text-ice">Days</h2>
      <p className="mb-3 text-xs text-subtle">Trading days run 5 PM to 5 PM Chicago time, as the CME and prop firms count them.</p>
      <div className="overflow-x-auto border border-line">
        <table className="w-full text-sm tabular-nums">
          <thead className="bg-glass text-left font-display text-[10px] uppercase tracking-[0.15em] text-subtle">
            <tr>
              <th className="px-4 py-2.5 font-medium">Day</th>
              <th className="px-3 py-2.5 text-right font-medium">Exits</th>
              <th className="px-3 py-2.5 text-right font-medium">P&amp;L</th>
              <th className="px-4 py-2.5 text-right font-medium">Share of profit</th>
            </tr>
          </thead>
          <tbody>
            {[...s.days].reverse().map((d) => {
              const best = s.bestDay?.day === d.day;
              return (
                <tr key={d.day} className="border-t border-line">
                  <td className="px-4 py-2">{fmtDay(d.day)}{best && <span className="ml-2 font-display text-[9px] uppercase tracking-[0.15em] text-ice-light">Best day</span>}</td>
                  <td className="px-3 py-2 text-right text-muted">{d.exits}</td>
                  <td className={`px-3 py-2 text-right ${d.pnl > 0 ? "text-gain" : d.pnl < 0 ? "text-loss" : ""}`}>{usd(d.pnl)}</td>
                  <td className="px-4 py-2 text-right text-muted">{s.profit > 0 && d.pnl > 0 ? pct(d.pnl / s.profit) : "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Rules({ a }: { a: AccountRow }) {
  const dd = DRAWDOWN_TYPES.find((d) => d.value === a.drawdown_type);
  const lines: [string, string][] = [
    ["Starting balance", a.starting_balance != null ? usd(a.starting_balance) : "Not set"],
    ["Profit target", a.profit_target != null ? usd(a.profit_target) : "None"],
    ["Max loss", a.max_loss != null ? `${usd(a.max_loss)}, ${(dd?.label ?? "Static").toLowerCase()}${a.drawdown_locks ? ", stops at the starting balance" : ""}` : "None"],
    ["Daily loss limit", a.daily_loss_limit != null ? usd(a.daily_loss_limit) : "None"],
    ["Consistency", a.consistency_pct != null ? `Best day at most ${a.consistency_pct}% of total profit` : "None"],
    ["Contracts", a.max_contracts != null ? `${a.max_contracts} micros at once` : "No limit"],
    ["Close by", a.close_by ? `${fmtClock(a.close_by)} Chicago time` : "Overnight allowed"],
    ["Fees per contract", a.fee_per_contract != null ? usd(a.fee_per_contract) : "Not set"],
  ];
  if (a.payout_days != null) lines.push(["Payouts", `${a.payout_days} days of ${usd(a.payout_day_min ?? 0)}+${a.payout_buffer ? `, ${usd(a.payout_buffer)} buffer` : ""}${a.payout_max ? `, up to ${usd(a.payout_max)} each` : ""}`]);
  const arctic = a.rules_source?.startsWith("https://arctic-funding.com");
  return (
    <section className="mt-10 grid gap-6 border border-line bg-glass p-5 lg:grid-cols-2">
      <div>
        <h2 className="mb-3 font-display text-[11px] uppercase tracking-[0.18em] text-ice">Rules</h2>
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5 text-sm">
          {lines.map(([k, v]) => (<Fragment key={k}><dt className="text-subtle">{k}</dt><dd className="text-fg/90">{v}</dd></Fragment>))}
        </dl>
      </div>
      {a.rules_source && (
        <div className="text-sm text-muted">
          <p>
            From <a href={a.rules_source} target="_blank" rel="noreferrer" className="text-ice-light hover:text-fg">the firm&apos;s rules page</a>
            {a.rules_checked_on && <>, as it read on {fmtDay(a.rules_checked_on)}</>}. Firms change rules, so check before relying on them.
          </p>
          {arctic && (
            <ul className="mt-3 list-disc space-y-1.5 pl-5 text-xs text-subtle">
              {PRESET_NOTES.map((n) => <li key={n}>{n}</li>)}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}

function Stat({ title, value, tone, sub }: { title: string; value: string; tone?: "pos" | "neg"; sub?: string }) {
  return (
    <div className="border border-line bg-glass p-4">
      <div className="font-display text-[10px] uppercase tracking-[0.18em] text-subtle">{title}</div>
      <div className={`mt-2 font-display text-xl font-semibold tracking-wide tabular-nums ${tone === "pos" ? "text-gain" : tone === "neg" ? "text-loss" : ""}`}>{value}</div>
      {sub && <div className="mt-1 text-[11px] text-subtle">{sub}</div>}
    </div>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Nav } from "@/components/Nav";
import { ReviewForm, Segmented } from "@/components/ReviewForm";
import { dayKey } from "@/lib/calendar";
import { TRADE_SELECT } from "@/lib/journal-data";
import { dayFlags, dayNet, isYmd, shiftDay, type Flag } from "@/lib/review";
import { loadReviewContext, type ReviewRow } from "@/lib/review-data";
import { getCalendar } from "@/lib/sources";
import { createClient } from "@/lib/supabase/server";
import { APP_TIMEZONE, dayBoundary, fmtDateTime } from "@/lib/time";
import { money, resultFor, type TradeRow } from "@/lib/trades";

export const metadata: Metadata = { title: "Daily review · Trading Guild" };

const input = "w-full border border-line-strong bg-ink px-3 py-2 text-sm placeholder:text-subtle outline-none transition-colors focus:border-ice";
const label = "mb-1.5 block font-display text-[10px] font-medium uppercase tracking-[0.18em] text-subtle";
const sectionTitle = "flex items-center gap-3 text-sm font-semibold tracking-[0.15em] before:h-3 before:w-0.5 before:bg-ice";
const time = (iso: string) => fmtDateTime(iso, { timeStyle: "short" });

export default function DayReviewPage({ params }: PageProps<"/review/[day]">) {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 p-6">
      <Suspense fallback={<p className="text-subtle">Loading…</p>}>
        <Day params={params} />
      </Suspense>
    </main>
  );
}

async function Day({ params }: { params: Promise<{ day: string }> }) {
  const { day } = await params;
  if (!isYmd(day)) notFound();

  const supabase = await createClient();
  const [{ data: claims }, { data: rows }, { data: reviewRow }, ctx] = await Promise.all([
    supabase.auth.getClaims(),
    supabase.from("trades").select(TRADE_SELECT).eq("is_backtest", false)
      .gte("entry_time", dayBoundary(day, "start")!).lte("entry_time", dayBoundary(day, "end")!).order("entry_time"),
    supabase.from("daily_reviews").select("*").eq("day", day).maybeSingle(),
    loadReviewContext(supabase),
  ]);
  const trades = ((rows ?? []) as TradeRow[]).map((t) => ({ t, r: resultFor(t) }));
  const review = (reviewRow ?? null) as ReviewRow | null;
  const flags = dayFlags(trades, ctx.limits, ctx.labels);
  const net = dayNet(trades);
  const closed = trades.filter(({ r }) => r.status !== "open");
  const wins = closed.filter(({ r }) => r.netPnl > 0).length;
  const breaks = flags.filter((f) => f.kind === "break").length;
  const tradeNo = new Map(trades.map(({ t }, i) => [t.id, `Trade ${i + 1} · ${time(t.entry_time)}`]));
  const heading = new Date(day + "T12:00:00Z").toLocaleDateString("en-US", { timeZone: "UTC", weekday: "long", month: "long", day: "numeric", year: "numeric" });
  const monthLabel = new Date(day + "T12:00:00Z").toLocaleDateString("en-US", { timeZone: "UTC", month: "long" });

  return (
    <>
      <Nav email={claims?.claims?.email as string | undefined} />
      <div className="mb-2 flex items-center justify-between text-sm">
        <Link href={`/review?m=${day.slice(0, 7)}`} className="text-subtle hover:text-fg">← {monthLabel} calendar</Link>
        <div className="flex gap-4">
          <Link href={`/review/${shiftDay(day, -1)}`} className="text-subtle hover:text-fg">← Previous day</Link>
          <Link href={`/review/${shiftDay(day, 1)}`} className="text-subtle hover:text-fg">Next day →</Link>
        </div>
      </div>
      <h1 className="mb-8 text-3xl font-bold tracking-wider">{heading}</h1>

      <div className="mb-10 grid grid-cols-2 gap-4 md:grid-cols-4">
        <Stat title="Net P&L" value={trades.length ? money(net) : "—"} tone={net > 0 ? "pos" : net < 0 ? "neg" : undefined} />
        <Stat title="Trades" value={String(trades.length)} />
        <Stat title="Win rate" value={closed.length ? `${Math.round((wins / closed.length) * 100)}%` : "—"} />
        <Stat title="Rule breaks" value={String(breaks)} tone={breaks ? "neg" : undefined} />
      </div>

      <div className="grid gap-12 lg:grid-cols-2">
        <section className="space-y-6">
          <h2 className={sectionTitle}>Before the session</h2>
          <ReviewForm day={day} part="pre" submitLabel="Save plan">
            <div className="grid gap-5 sm:grid-cols-2">
              <Segmented name="bias" label="HTF bias" value={review?.bias ?? null}
                options={[{ value: "bullish", label: "Bullish" }, { value: "bearish", label: "Bearish" }, { value: "neutral", label: "Neutral" }]} />
              <Segmented name="readiness" label="Readiness (1 = off, 5 = sharp)" value={review?.readiness ?? null}
                options={[1, 2, 3, 4, 5].map((n) => ({ value: String(n), label: String(n) }))} />
            </div>
            <label className="block"><span className={label}>Key levels</span>
              <textarea name="key_levels" defaultValue={review?.key_levels ?? ""} className={`${input} min-h-20`}
                placeholder="Previous day high/low, HTF swing points, the Candle 2 range you're watching." />
            </label>
            <label className="block"><span className={label}>Plan</span>
              <textarea name="plan" defaultValue={review?.plan ?? ""} className={`${input} min-h-28`}
                placeholder="If price does X, I look for Y. What would make you sit out today?" />
            </label>
          </ReviewForm>
          <div>
            <span className={label}>On the calendar</span>
            <Suspense fallback={<p className="text-sm text-subtle">Loading events…</p>}>
              <DayEvents day={day} />
            </Suspense>
          </div>
        </section>

        <section className="space-y-6">
          <h2 className={sectionTitle}>The session</h2>
          <Flags flags={flags} tradeNo={tradeNo} traded={trades.length > 0} limitsSet={!!ctx.limits && Object.values(ctx.limits).some((v) => v != null)} />
          {trades.length === 0 ? (
            <p className="text-sm text-muted">
              No live trades logged. A day spent waiting for your setup still counts. <Link href="/journal/new" className="text-ice-light hover:text-fg">Log a trade</Link>
            </p>
          ) : (
            <div className="overflow-x-auto border border-line">
              <table className="w-full text-sm">
                <thead className="bg-glass text-left font-display text-[10px] uppercase tracking-[0.15em] text-subtle">
                  <tr><th className="px-3 py-2">Time</th><th className="px-3 py-2">Contract</th><th className="px-3 py-2">Setup</th><th className="px-3 py-2 text-right">R</th><th className="px-3 py-2 text-right">Net</th><th className="px-3 py-2">Plan</th></tr>
                </thead>
                <tbody>
                  {trades.map(({ t, r }) => (
                    <tr key={t.id} className="border-t border-line hover:bg-glass">
                      <td className="px-3 py-2"><Link href={`/journal/${t.id}`} className="hover:underline">{time(t.entry_time)}</Link></td>
                      <td className="px-3 py-2">{t.instrument} <span className={t.direction === "long" ? "text-gain" : "text-loss"}>{t.direction}</span> ×{t.contracts}</td>
                      <td className="px-3 py-2 text-muted">{[t.timeframe_pair, t.entry_candle].filter(Boolean).join(" · ") || "—"}</td>
                      <td className="px-3 py-2 text-right">{r.rMultiple ?? "—"}</td>
                      <td className={`px-3 py-2 text-right ${r.status === "open" ? "text-subtle" : r.netPnl >= 0 ? "text-gain" : "text-loss"}`}>{r.status === "open" ? "open" : money(r.netPnl)}</td>
                      <td className="px-3 py-2">{t.followed_plan == null ? "—" : t.followed_plan ? "✓" : "✗"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      <section className="mt-14 space-y-6">
        <h2 className={sectionTitle}>After the session</h2>
        <ReviewForm day={day} part="post" submitLabel="Save review">
          <div className="grid gap-5 md:grid-cols-3">
            <label className="block"><span className={label}>What went well</span>
              <textarea name="went_well" defaultValue={review?.went_well ?? ""} className={`${input} min-h-28`} placeholder="Where you followed the process." />
            </label>
            <label className="block"><span className={label}>What to improve</span>
              <textarea name="to_improve" defaultValue={review?.to_improve ?? ""} className={`${input} min-h-28`} placeholder="Where you drifted from the plan, and why." />
            </label>
            <label className="block"><span className={label}>Lesson for tomorrow</span>
              <textarea name="lesson" defaultValue={review?.lesson ?? ""} className={`${input} min-h-28`} placeholder="One thing to carry into the next session." />
            </label>
          </div>
          <Segmented name="grade" label="Grade the process, not the P&L" value={review?.grade ?? null}
            options={["A", "B", "C", "D", "F"].map((g) => ({ value: g, label: g }))} />
        </ReviewForm>
      </section>
    </>
  );
}

function Flags({ flags, tradeNo, traded, limitsSet }: { flags: Flag[]; tradeNo: Map<string, string>; traded: boolean; limitsSet: boolean }) {
  if (!traded) return null;
  if (!flags.length) {
    return <p className="border border-gain/30 bg-gain/5 p-3 text-sm text-gain">Clean day: no rule breaks or warnings.</p>;
  }
  return (
    <div className="space-y-2">
      <ul className="divide-y divide-line border border-line">
        {flags.map((f, i) => (
          <li key={i} className="flex gap-3 px-3 py-2 text-sm">
            <span className={`mt-0.5 shrink-0 font-display text-[10px] uppercase tracking-widest ${f.kind === "break" ? "text-loss" : "text-amber-300"}`}>
              {f.kind === "break" ? "Break" : "Check"}
            </span>
            <span className="flex-1">
              {f.text}
              {f.tradeId && <Link href={`/journal/${f.tradeId}`} className="ml-2 whitespace-nowrap text-xs text-subtle hover:text-fg">{tradeNo.get(f.tradeId)}</Link>}
            </span>
          </li>
        ))}
      </ul>
      {!limitsSet && <p className="text-xs text-subtle">Risk limits aren&apos;t set yet, so only process checks run. <Link href="/playbook" className="text-ice-light hover:text-fg">Set them in your playbook.</Link></p>}
    </div>
  );
}

async function DayEvents({ day }: { day: string }) {
  const cal = await getCalendar();
  const events = cal.events.filter((e) => dayKey(e.time, APP_TIMEZONE) === day);
  if (!events.length) {
    const keys = cal.events.map((e) => dayKey(e.time, APP_TIMEZONE));
    const covered = keys.length > 0 && day >= keys[0] && day <= keys[keys.length - 1];
    return <p className="text-sm text-subtle">{covered ? "No medium or high-impact US events." : "The free calendar feed only covers the current week."}</p>;
  }
  return (
    <ul className="divide-y divide-line border border-line">
      {events.map((e) => (
        <li key={e.title + e.time} className="flex items-center gap-3 px-3 py-2 text-sm">
          <span className="w-16 shrink-0 text-muted">{e.allDay ? "All day" : time(e.time)}</span>
          <span className={`h-2 w-2 shrink-0 ${e.impact === "High" ? "bg-loss" : e.impact === "Medium" ? "bg-amber-400" : "bg-subtle"}`} title={e.impact} />
          <span className="flex-1">{e.title}</span>
          {e.forecast && <span className="text-xs text-subtle">f {e.forecast}</span>}
        </li>
      ))}
    </ul>
  );
}

function Stat({ title, value, tone }: { title: string; value: string; tone?: "pos" | "neg" }) {
  return (
    <div className="border border-line bg-glass p-4">
      <div className="font-display text-[10px] uppercase tracking-[0.18em] text-subtle">{title}</div>
      <div className={`mt-2 font-display text-2xl font-semibold tracking-wide ${tone === "pos" ? "text-gain" : tone === "neg" ? "text-loss" : ""}`}>{value}</div>
    </div>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { Nav } from "@/components/Nav";
import { dayKey } from "@/lib/calendar";
import { TRADE_SELECT } from "@/lib/journal-data";
import { dayFlags, dayNet, isYm, lastDayOfMonth, monthGrid, shiftMonth, type DayTrade } from "@/lib/review";
import { hasPlan, hasReview, loadReviewContext, type ReviewRow } from "@/lib/review-data";
import { createClient } from "@/lib/supabase/server";
import { APP_TIMEZONE, dayBoundary } from "@/lib/time";
import { money, resultFor, type TradeRow } from "@/lib/trades";

export const metadata: Metadata = { title: "Review · Trading Guild" };

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || "";

export default function ReviewPage({ searchParams }: PageProps<"/review">) {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 p-6">
      <Suspense fallback={<p className="text-subtle">Loading…</p>}>
        <Month searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

type DaySummary = { trades: number; net: number; breaks: number; warns: number; review?: ReviewRow };

async function Month({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection(); // "today" depends on the request time
  const sp = await searchParams;
  const today = dayKey(new Date().toISOString(), APP_TIMEZONE);
  const ym = isYm(one(sp.m)) ? one(sp.m) : today.slice(0, 7);
  const first = ym + "-01";
  const last = lastDayOfMonth(ym);

  const supabase = await createClient();
  const [{ data: claims }, { data: rows }, { data: reviewRows }, ctx] = await Promise.all([
    supabase.auth.getClaims(),
    supabase.from("trades").select(TRADE_SELECT).eq("is_backtest", false)
      .gte("entry_time", dayBoundary(first, "start")!).lte("entry_time", dayBoundary(last, "end")!).order("entry_time"),
    supabase.from("daily_reviews").select("*").gte("day", first).lte("day", last),
    loadReviewContext(supabase),
  ]);

  // Group the month's live trades by local trading day
  const byDay = new Map<string, DayTrade[]>();
  for (const t of (rows ?? []) as TradeRow[]) {
    const k = dayKey(t.entry_time, APP_TIMEZONE);
    byDay.set(k, [...(byDay.get(k) ?? []), { t, r: resultFor(t) }]);
  }
  const reviews = new Map(((reviewRows ?? []) as ReviewRow[]).map((r) => [r.day, r]));
  const days = new Map<string, DaySummary>();
  for (const k of new Set([...byDay.keys(), ...reviews.keys()])) {
    const ts = byDay.get(k) ?? [];
    const flags = dayFlags(ts, ctx.limits, ctx.labels);
    days.set(k, { trades: ts.length, net: dayNet(ts), breaks: flags.filter((f) => f.kind === "break").length, warns: flags.filter((f) => f.kind === "warn").length, review: reviews.get(k) });
  }

  const traded = [...days.values()].filter((d) => d.trades > 0);
  const monthNet = Math.round(traded.reduce((s, d) => s + d.net, 0) * 100) / 100;
  const green = traded.filter((d) => d.net > 0).length;
  const red = traded.filter((d) => d.net < 0).length;
  const reviewed = traded.filter((d) => hasReview(d.review)).length;
  const breaks = traded.reduce((s, d) => s + d.breaks, 0);
  const biggest = Math.max(1, ...traded.map((d) => Math.abs(d.net)));
  const title = new Date(first + "T12:00:00Z").toLocaleDateString("en-US", { timeZone: "UTC", month: "long", year: "numeric" });

  return (
    <>
      <Nav email={claims?.claims?.email as string | undefined} />
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-wider">Daily review</h1>
          <p className="mt-2 text-muted">Plan before the open, review after the close. Live trades only.</p>
        </div>
        <Link href={`/review/${today}`} className="bg-ice px-4 py-2 font-display text-[11px] font-semibold uppercase tracking-widest transition-colors hover:bg-ice-light">
          Today&apos;s review →
        </Link>
      </div>

      <div className="mb-8 grid grid-cols-2 gap-4 md:grid-cols-4">
        <Stat title="Month net" value={money(monthNet)} tone={monthNet > 0 ? "pos" : monthNet < 0 ? "neg" : undefined} />
        <Stat title="Green / red days" value={`${green} / ${red}`} />
        <Stat title="Days reviewed" value={traded.length ? `${reviewed} of ${traded.length}` : "—"} />
        <Stat title="Rule breaks" value={String(breaks)} tone={breaks ? "neg" : undefined} />
      </div>

      <div className="mb-3 flex items-center justify-between">
        <Link href={`/review?m=${shiftMonth(ym, -1)}`} className="px-2 py-1 text-sm text-subtle hover:text-fg">← {shiftLabel(ym, -1)}</Link>
        <h2 className="text-lg font-semibold tracking-[0.15em]">{title}</h2>
        <Link href={`/review?m=${shiftMonth(ym, 1)}`} className="px-2 py-1 text-sm text-subtle hover:text-fg">{shiftLabel(ym, 1)} →</Link>
      </div>

      <div className="grid grid-cols-7 border-l border-t border-line">
        {WEEKDAYS.map((w) => (
          <div key={w} className="border-b border-r border-line bg-glass px-2 py-1.5 text-center font-display text-[10px] uppercase tracking-[0.18em] text-subtle">{w}</div>
        ))}
        {monthGrid(ym).flat().map((d, i) =>
          d ? <DayCell key={d} day={d} s={days.get(d)} today={today} biggest={biggest} weekend={i % 7 >= 5} /> : <div key={`pad-${i}`} className="border-b border-r border-line" />,
        )}
      </div>

      <p className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-xs text-subtle">
        <span><Dot className="bg-ice" /> Plan written</span>
        <span><Dot className="bg-gain" /> Review written</span>
        <span><span className="text-loss">▲</span> Rule breaks</span>
        <span>Shading: deeper colour = bigger day, relative to this month.</span>
      </p>
    </>
  );
}

function shiftLabel(ym: string, n: number) {
  return new Date(shiftMonth(ym, n) + "-01T12:00:00Z").toLocaleDateString("en-US", { timeZone: "UTC", month: "short" });
}

function DayCell({ day, s, today, biggest, weekend }: { day: string; s?: DaySummary; today: string; biggest: number; weekend: boolean }) {
  const traded = !!s?.trades;
  const strength = traded ? 0.08 + 0.32 * Math.min(1, Math.abs(s.net) / biggest) : 0;
  const bg = traded && s.net !== 0 ? `rgb(${s.net > 0 ? "47 214 160" : "255 90 106"} / ${strength.toFixed(2)})` : undefined;
  const future = day > today;
  return (
    <Link href={`/review/${day}`} style={{ background: bg }}
      className={`group relative flex min-h-24 flex-col justify-between border-b border-r border-line p-2 transition-colors hover:bg-white/5 ${day === today ? "outline outline-1 -outline-offset-1 outline-ice" : ""} ${future ? "opacity-50" : ""} ${weekend && !traded ? "bg-black/30" : ""}`}>
      <div className="flex items-start justify-between">
        <span className={`font-display text-xs ${day === today ? "text-ice-light" : "text-muted"}`}>{Number(day.slice(8))}</span>
        {s?.review?.grade && <span className="border border-line-strong px-1 font-display text-[10px] text-fg">{s.review.grade}</span>}
      </div>
      {traded && (
        <div className="text-center">
          <div className={`font-display text-sm font-semibold tracking-wide ${s.net > 0 ? "text-gain" : s.net < 0 ? "text-loss" : "text-fg"}`}>{money(s.net)}</div>
          <div className="text-[11px] text-muted">{s.trades} trade{s.trades === 1 ? "" : "s"}</div>
        </div>
      )}
      <div className="flex items-center gap-1.5">
        {hasPlan(s?.review) && <Dot className="bg-ice" title="Plan written" />}
        {hasReview(s?.review) && <Dot className="bg-gain" title="Review written" />}
        {!!s?.breaks && <span className="ml-auto text-[11px] text-loss" title="Rule breaks">▲{s.breaks}</span>}
      </div>
    </Link>
  );
}

function Dot({ className, title }: { className: string; title?: string }) {
  return <span title={title} className={`inline-block h-1.5 w-1.5 rounded-full align-middle ${className}`} />;
}

function Stat({ title, value, tone }: { title: string; value: string; tone?: "pos" | "neg" }) {
  return (
    <div className="border border-line bg-glass p-4">
      <div className="font-display text-[10px] uppercase tracking-[0.18em] text-subtle">{title}</div>
      <div className={`mt-2 font-display text-2xl font-semibold tracking-wide ${tone === "pos" ? "text-gain" : tone === "neg" ? "text-loss" : ""}`}>{value}</div>
    </div>
  );
}

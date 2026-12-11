import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { MarketMap } from "@/components/MarketMap";
import { Nav } from "@/components/Nav";
import { dayKey, groupByDay, type CalendarEvent } from "@/lib/calendar";
import { parseNtTime } from "@/lib/ninjatrader";
import { getCalendar, getHeadlines, NEWS_SOURCES } from "@/lib/sources";
import { APP_TIMEZONE } from "@/lib/time";
import { viewerEmail } from "@/lib/viewer";

export const metadata: Metadata = { title: "Today · Trading Guild" };

const ET = "America/New_York";
const fmt = (iso: string, timeZone: string, opts: Intl.DateTimeFormatOptions) =>
  new Date(iso).toLocaleString("en-US", { timeZone, ...opts });
const clock = (iso: string, tz: string) => fmt(iso, tz, { hour: "numeric", minute: "2-digit" });

export default function TodayPage() {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 p-6">
      <Suspense fallback={<div className="mb-10 h-14" />}>
        <Header />
      </Suspense>
      <Suspense fallback={<p className="text-subtle">Loading the day…</p>}>
        <Today />
      </Suspense>
    </main>
  );
}

async function Header() {
  return <Nav email={await viewerEmail()} />;
}

async function Today() {
  await connection(); // "today" depends on the request time
  const now = new Date();
  const today = dayKey(now.toISOString(), APP_TIMEZONE);
  const [y, m, d] = today.split("-").map(Number);
  const nyOpen = parseNtTime(`${m}/${d}/${y} 9:30:00 AM`, ET)!;
  const nyClose = parseNtTime(`${m}/${d}/${y} 4:00:00 PM`, ET)!;

  const cal = await getCalendar();
  const days = groupByDay(cal.events, APP_TIMEZONE);
  const todays = days.find(([k]) => k === today)?.[1] ?? [];
  const ahead = days.filter(([k]) => k > today);

  return (
    <div className="space-y-12">
      <section>
        <h1 className="text-3xl font-bold tracking-wider">Today</h1>
        <p className="mt-2 text-muted">
          {fmt(now.toISOString(), APP_TIMEZONE, { weekday: "long", month: "long", day: "numeric" })} · Arizona time
        </p>
        <div className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-4">
          <Clock label="NY open" iso={nyOpen} />
          <Clock label="NY close" iso={nyClose} />
          <Clock label="Red-folder events" value={String(todays.filter((e) => e.impact === "High").length)} />
          <Clock label="All US events" value={String(todays.filter((e) => e.impact !== "Holiday").length)} />
        </div>
      </section>

      <Suspense fallback={null}>
        <MarketMapSection />
      </Suspense>

      <section className="space-y-4">
        <SectionTitle>Economic calendar</SectionTitle>
        {!cal.ok ? (
          <p className="text-sm text-muted">
            The calendar feed isn&apos;t responding right now. Check{" "}
            <a className="text-ice-light hover:text-fg" href="https://www.forexfactory.com/calendar" target="_blank" rel="noreferrer">Forex Factory</a> directly.
          </p>
        ) : (
          <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
            <div>
              <h3 className="mb-3 font-display text-[10px] uppercase tracking-[0.18em] text-subtle">Today</h3>
              {todays.length ? <EventList events={todays} /> : (
                <p className="border border-line bg-glass p-4 text-sm text-muted">No medium or high-impact US releases today.</p>
              )}
            </div>
            <div>
              <h3 className="mb-3 font-display text-[10px] uppercase tracking-[0.18em] text-subtle">Rest of the week</h3>
              <div className="space-y-4">
                {ahead.length ? ahead.map(([day, events]) => (
                  <div key={day}>
                    <div className="mb-1 text-xs text-muted">{fmt(events[0].time, APP_TIMEZONE, { weekday: "long", month: "short", day: "numeric" })}</div>
                    <EventList events={events} compact />
                  </div>
                )) : <p className="text-sm text-subtle">Nothing else scheduled this week.</p>}
              </div>
            </div>
          </div>
        )}
        <p className="text-xs text-subtle">
          Calendar data: <a className="hover:text-fg" href="https://www.forexfactory.com/calendar" target="_blank" rel="noreferrer">Forex Factory</a>, refreshed hourly. US medium and high impact only.
        </p>
      </section>

      <section className="space-y-4">
        <SectionTitle>Headlines</SectionTitle>
        <div className="grid gap-6 md:grid-cols-3">
          {NEWS_SOURCES.map((s) => (
            <Suspense key={s.id} fallback={<div className="h-64 border border-line bg-glass" />}>
              <Headlines name={s.name} url={s.url} />
            </Suspense>
          ))}
        </div>
      </section>
    </div>
  );
}

/** Private to the site's owner; renders nothing for members and visitors. */
async function MarketMapSection() {
  const map = await MarketMap();
  if (!map) return null;
  return (
    <section className="space-y-4">
      <SectionTitle>Market map</SectionTitle>
      {map}
    </section>
  );
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return <h2 className="flex items-center gap-3 text-sm font-semibold tracking-[0.15em] before:h-3 before:w-0.5 before:bg-ice">{children}</h2>;
}

function Clock({ label, iso, value }: { label: string; iso?: string; value?: string }) {
  return (
    <div className="border border-line bg-glass p-4">
      <div className="font-display text-[10px] uppercase tracking-[0.18em] text-subtle">{label}</div>
      <div className="mt-2 font-display text-xl font-semibold tracking-wide">{iso ? clock(iso, APP_TIMEZONE) : value}</div>
      {iso && <div className="mt-1 text-xs text-subtle">{clock(iso, ET)} ET</div>}
    </div>
  );
}

function ImpactPill({ impact }: { impact: CalendarEvent["impact"] }) {
  const style =
    impact === "High" ? "border-loss/60 text-loss" : impact === "Medium" ? "border-amber-400/50 text-amber-300" : "border-line-strong text-subtle";
  return <span className={`inline-block w-16 border px-1.5 py-0.5 text-center font-display text-[9px] uppercase tracking-widest ${style}`}>{impact === "Medium" ? "Med" : impact}</span>;
}

function EventList({ events, compact }: { events: CalendarEvent[]; compact?: boolean }) {
  return (
    <ul className="divide-y divide-line border border-line bg-glass">
      {events.map((e) => (
        <li key={e.time + e.title} className={`flex items-center gap-4 px-4 ${compact ? "py-2" : "py-3"}`}>
          <div className="w-24 shrink-0">
            <div className="font-display text-sm tracking-wide">{e.allDay ? "All day" : clock(e.time, APP_TIMEZONE)}</div>
            {!e.allDay && !compact && <div className="text-[11px] text-subtle">{clock(e.time, ET)} ET</div>}
          </div>
          <ImpactPill impact={e.impact} />
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm">{e.title}</div>
            {!compact && (e.forecast || e.previous) && (
              <div className="text-xs text-subtle">
                {e.forecast && <>Forecast <span className="text-muted">{e.forecast}</span></>}
                {e.forecast && e.previous && " · "}
                {e.previous && <>Previous <span className="text-muted">{e.previous}</span></>}
              </div>
            )}
          </div>
          {e.impact === "High" && !compact && (
            <span className="hidden shrink-0 text-[11px] text-loss sm:inline">Stand aside ±5 min</span>
          )}
        </li>
      ))}
    </ul>
  );
}

async function Headlines({ name, url }: { name: string; url: string }) {
  const { ok, items } = await getHeadlines(url);
  return (
    <div className="border border-line bg-glass">
      <div className="border-b border-line px-4 py-3 font-display text-[10px] uppercase tracking-[0.18em] text-muted">{name}</div>
      {!ok ? (
        <p className="p-4 text-sm text-subtle">Feed unavailable right now.</p>
      ) : (
        <ul className="divide-y divide-line">
          {items.map((i) => (
            <li key={i.link}>
              <a href={i.link} target="_blank" rel="noreferrer" className="block px-4 py-2.5 text-sm transition-colors hover:bg-white/5">
                <span className="line-clamp-2">{i.title}</span>
                {i.published && <span className="mt-0.5 block text-[11px] text-subtle">{fmt(i.published, APP_TIMEZONE, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</span>}
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

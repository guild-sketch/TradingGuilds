// Economic calendar from Forex Factory's free weekly JSON feed (unofficial, rate-limited,
// so the server fetches it at most hourly). We keep US events of medium/high impact.

export const CALENDAR_URL = "https://nfs.faireconomy.media/ff_calendar_thisweek.json";

export interface RawCalendarEvent {
  title?: string;
  country?: string;
  date?: string; // e.g. 2026-12-08T08:30:00-05:00
  impact?: string; // High | Medium | Low | Holiday
  forecast?: string;
  previous?: string;
}

export interface CalendarEvent {
  title: string;
  time: string; // ISO
  impact: "High" | "Medium" | "Holiday";
  forecast: string | null;
  previous: string | null;
  allDay: boolean;
}

export function normalizeCalendar(raw: unknown): CalendarEvent[] {
  if (!Array.isArray(raw)) return [];
  return (raw as RawCalendarEvent[])
    .filter((e) => e && e.country === "USD" && (e.impact === "High" || e.impact === "Medium" || e.impact === "Holiday"))
    .map((e) => {
      const d = new Date(e.date ?? "");
      return {
        title: String(e.title ?? "").trim(),
        time: Number.isNaN(d.getTime()) ? "" : d.toISOString(),
        impact: e.impact as CalendarEvent["impact"],
        forecast: e.forecast?.trim() || null,
        previous: e.previous?.trim() || null,
        // Feed marks all-day items (holidays, some speeches) at local midnight
        allDay: e.impact === "Holiday" || /T00:00:00/.test(e.date ?? ""),
      };
    })
    .filter((e) => e.title && e.time)
    .sort((a, b) => a.time.localeCompare(b.time));
}

/** YYYY-MM-DD of an instant in a time zone. */
export function dayKey(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
}

export function groupByDay(events: CalendarEvent[], timeZone: string): [string, CalendarEvent[]][] {
  const map = new Map<string, CalendarEvent[]>();
  for (const e of events) {
    const k = dayKey(e.time, timeZone);
    map.set(k, [...(map.get(k) ?? []), e]);
  }
  return [...map.entries()];
}

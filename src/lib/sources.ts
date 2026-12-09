// Server-side fetchers for public data, cached so the site stays fast and polite
// to free sources. Failures are cached briefly so a flaky source retries soon.
import { cacheLife } from "next/cache";
import { CALENDAR_URL, normalizeCalendar, type CalendarEvent } from "./calendar";
import { parseFeed, type FeedItem } from "./rss";
import { channelIdFromHtml, channelRef } from "./youtube";

const UA = "Mozilla/5.0 (compatible; TradingGuild/1.0; +https://github.com/guild-sketch/TradingGuilds)";

async function get(url: string, accept: string): Promise<string | null> {
  try {
    const res = await fetch(url, { headers: { "User-Agent": UA, Accept: accept }, signal: AbortSignal.timeout(8000) });
    return res.ok ? await res.text() : null;
  } catch {
    return null;
  }
}

export async function getCalendar(): Promise<{ ok: boolean; events: CalendarEvent[] }> {
  "use cache";
  const text = await get(CALENDAR_URL, "application/json");
  let events: CalendarEvent[] = [];
  try {
    events = text ? normalizeCalendar(JSON.parse(text)) : [];
  } catch {}
  if (!events.length) {
    cacheLife("minutes");
    return { ok: false, events };
  }
  cacheLife("hours");
  return { ok: true, events };
}

export const NEWS_SOURCES = [
  { id: "marketwatch", name: "MarketWatch", url: "https://feeds.content.dowjones.io/public/rss/mw_topstories" },
  { id: "fed", name: "Federal Reserve", url: "https://www.federalreserve.gov/feeds/press_all.xml" },
  { id: "wsj", name: "WSJ Markets", url: "https://feeds.content.dowjones.io/public/rss/RSSMarketsMain" },
] as const;

export async function getHeadlines(url: string, limit = 8): Promise<{ ok: boolean; items: FeedItem[] }> {
  "use cache";
  const xml = await get(url, "application/rss+xml, application/xml, text/xml");
  // Newest first: some feeds (WSJ) aren't in date order
  const items = (xml ? parseFeed(xml) : [])
    .sort((a, b) => (b.published ?? "").localeCompare(a.published ?? ""))
    .slice(0, limit);
  if (!items.length) {
    cacheLife("minutes");
    return { ok: false, items };
  }
  cacheLife({ stale: 300, revalidate: 900, expire: 86400 });
  return { ok: true, items };
}

export interface VideoMeta {
  title: string;
  author: string;
  authorUrl: string | null;
}

export async function getVideoMeta(url: string): Promise<VideoMeta | null> {
  "use cache";
  const text = await get(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(url)}`, "application/json");
  try {
    const j = text ? JSON.parse(text) : null;
    if (j?.title) {
      cacheLife("weeks");
      const authorUrl = typeof j.author_url === "string" && j.author_url.startsWith("https://www.youtube.com/") ? j.author_url : null;
      return { title: String(j.title), author: String(j.author_name ?? ""), authorUrl };
    }
  } catch {}
  cacheLife("hours");
  return null;
}

export async function getChannelUploads(url: string, limit = 4): Promise<FeedItem[]> {
  "use cache";
  const ref = channelRef(url);
  let id = ref?.id ?? null;
  if (!id && ref?.handle) {
    const html = await get(`https://www.youtube.com/@${ref.handle}`, "text/html");
    id = html ? channelIdFromHtml(html) : null;
  }
  const xml = id ? await get(`https://www.youtube.com/feeds/videos.xml?channel_id=${id}`, "application/atom+xml") : null;
  const items = xml ? parseFeed(xml).slice(0, limit) : [];
  if (items.length) cacheLife("hours");
  else cacheLife("minutes");
  return items;
}

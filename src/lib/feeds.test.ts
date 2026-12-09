import { describe, expect, it } from "vitest";
import { parseFeed, decodeEntities } from "./rss";
import { normalizeCalendar, groupByDay } from "./calendar";
import { channelIdFromHtml, channelRef, videoId } from "./youtube";

describe("rss", () => {
  it("parses RSS 2.0 items with CDATA and entities", () => {
    const xml = `<rss version="2.0"><channel><title>X</title>
      <item><title><![CDATA[Stocks rise & yields fall]]></title><link>https://ex.com/a</link><pubDate>Tue, 08 Dec 2026 19:05:00 GMT</pubDate></item>
      <item><title>Fed&#8217;s view</title><link>https://ex.com/b</link></item>
      <item><title>No link</title></item></channel></rss>`;
    const items = parseFeed(xml);
    expect(items).toHaveLength(2);
    expect(items[0]).toEqual({ title: "Stocks rise & yields fall", link: "https://ex.com/a", published: "2026-12-08T19:05:00.000Z" });
    expect(items[1].title).toBe("Fed’s view");
  });
  it("parses YouTube Atom feeds", () => {
    const xml = `<feed xmlns="http://www.w3.org/2005/Atom"><entry><yt:videoId>abcdefghijk</yt:videoId><title>Video one</title>
      <link rel="alternate" href="https://www.youtube.com/watch?v=abcdefghijk"/><published>2026-12-01T15:00:00+00:00</published></entry></feed>`;
    expect(parseFeed(xml)).toEqual([{ title: "Video one", link: "https://www.youtube.com/watch?v=abcdefghijk", published: "2026-12-01T15:00:00.000Z", id: "abcdefghijk" }]);
  });
  it("strips tags", () => expect(decodeEntities("<b>Hi</b> &amp; bye")).toBe("Hi & bye"));
});

describe("calendar", () => {
  const raw = [
    { title: "CPI m/m", country: "USD", date: "2026-12-10T08:30:00-05:00", impact: "High", forecast: "0.3%", previous: "0.2%" },
    { title: "Unemployment Claims", country: "USD", date: "2026-12-10T08:30:00-05:00", impact: "Medium", forecast: "225K", previous: "" },
    { title: "German ZEW", country: "EUR", date: "2026-12-09T05:00:00-05:00", impact: "High" },
    { title: "Crude Oil Inventories", country: "USD", date: "2026-12-09T10:30:00-05:00", impact: "Low" },
    { title: "FOMC Statement", country: "USD", date: "2026-12-09T14:00:00-05:00", impact: "High", forecast: "", previous: "" },
  ];
  const ev = normalizeCalendar(raw);
  it("keeps US medium/high events, sorted", () => {
    expect(ev.map((e) => e.title)).toEqual(["FOMC Statement", "CPI m/m", "Unemployment Claims"]);
    expect(ev[1].time).toBe("2026-12-10T13:30:00.000Z");
    expect(ev[2].previous).toBeNull();
  });
  it("groups by Arizona day", () => {
    const g = groupByDay(ev, "America/Phoenix");
    expect(g.map(([d, e]) => [d, e.length])).toEqual([["2026-12-09", 1], ["2026-12-10", 2]]);
  });
  it("tolerates junk", () => expect(normalizeCalendar({ nope: 1 })).toEqual([]));
});

describe("youtube", () => {
  it("extracts video IDs", () => {
    expect(videoId("https://www.youtube.com/watch?v=yiuFUp0kFz8&t=3729s")).toBe("yiuFUp0kFz8");
    expect(videoId("https://youtu.be/m4WOwgUMQuc")).toBe("m4WOwgUMQuc");
    expect(videoId("https://www.youtube.com/shorts/8LRQIDAzyv8")).toBe("8LRQIDAzyv8");
    expect(videoId("https://example.com/watch?v=x")).toBeNull();
  });
  it("reads channel refs", () => {
    expect(channelRef("https://www.youtube.com/@ttrades_edu")).toEqual({ handle: "ttrades_edu" });
    expect(channelRef("https://www.youtube.com/channel/UCHyoJf1L7XckC-EcXie4V-w")).toEqual({ id: "UCHyoJf1L7XckC-EcXie4V-w" });
  });
  it("finds the channel ID in page HTML", () => {
    expect(channelIdFromHtml('<link rel="canonical" href="https://www.youtube.com/channel/UCHyoJf1L7XckC-EcXie4V-w">')).toBe("UCHyoJf1L7XckC-EcXie4V-w");
    expect(channelIdFromHtml('..."externalId":"UCCbv0qixG-cyokxEY3kELtg"...')).toBe("UCCbv0qixG-cyokxEY3kELtg");
  });
});

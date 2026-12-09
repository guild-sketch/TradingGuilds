// YouTube helpers that need no API key: oEmbed for video details, the public
// channel feed for latest uploads, and the channel page to resolve an @handle.

export function videoId(url: string): string | null {
  try {
    const u = new URL(url);
    if (u.hostname === "youtu.be") return u.pathname.slice(1).split("/")[0] || null;
    if (u.hostname.endsWith("youtube.com")) {
      if (u.pathname === "/watch") return u.searchParams.get("v");
      const m = u.pathname.match(/^\/(?:shorts|embed|live)\/([\w-]{11})/);
      if (m) return m[1];
    }
  } catch {}
  return null;
}

export function channelRef(url: string): { handle?: string; id?: string } | null {
  try {
    const u = new URL(url);
    if (!u.hostname.endsWith("youtube.com")) return null;
    const h = u.pathname.match(/^\/@([\w.-]+)/);
    if (h) return { handle: h[1] };
    const c = u.pathname.match(/^\/channel\/(UC[\w-]{22})/);
    if (c) return { id: c[1] };
  } catch {}
  return null;
}

export const thumbnail = (id: string) => `https://i.ytimg.com/vi/${id}/mqdefault.jpg`;

/** Pull the channel ID out of a channel page's HTML. */
export function channelIdFromHtml(html: string): string | null {
  const m =
    html.match(/<link rel="canonical" href="https:\/\/www\.youtube\.com\/channel\/(UC[\w-]{22})"/) ??
    html.match(/"externalId":"(UC[\w-]{22})"/) ??
    html.match(/"channelId":"(UC[\w-]{22})"/);
  return m ? m[1] : null;
}

// ETF market map: what's leading and lagging today, as context for MES and MNQ.
// Quotes come from Finnhub's free quote endpoint (needs FINNHUB_API_KEY on the server).

export type EtfGroup = "Indexes" | "Sectors" | "Semis and cross-asset";
export type Etf = { symbol: string; name: string; group: EtfGroup };

export const ETFS: Etf[] = [
  { symbol: "SPY", name: "S&P 500", group: "Indexes" },
  { symbol: "QQQ", name: "Nasdaq 100", group: "Indexes" },
  { symbol: "DIA", name: "Dow 30", group: "Indexes" },
  { symbol: "IWM", name: "Russell 2000", group: "Indexes" },
  { symbol: "XLK", name: "Technology", group: "Sectors" },
  { symbol: "XLC", name: "Communication", group: "Sectors" },
  { symbol: "XLY", name: "Discretionary", group: "Sectors" },
  { symbol: "XLF", name: "Financials", group: "Sectors" },
  { symbol: "XLV", name: "Health care", group: "Sectors" },
  { symbol: "XLI", name: "Industrials", group: "Sectors" },
  { symbol: "XLE", name: "Energy", group: "Sectors" },
  { symbol: "XLP", name: "Staples", group: "Sectors" },
  { symbol: "XLU", name: "Utilities", group: "Sectors" },
  { symbol: "XLB", name: "Materials", group: "Sectors" },
  { symbol: "XLRE", name: "Real estate", group: "Sectors" },
  { symbol: "SMH", name: "Semiconductors", group: "Semis and cross-asset" },
  { symbol: "TLT", name: "20+ yr Treasuries", group: "Semis and cross-asset" },
  { symbol: "UUP", name: "US dollar", group: "Semis and cross-asset" },
  { symbol: "GLD", name: "Gold", group: "Semis and cross-asset" },
  { symbol: "USO", name: "Crude oil", group: "Semis and cross-asset" },
  { symbol: "VIXY", name: "VIX futures", group: "Semis and cross-asset" },
];

export type EtfQuote = Etf & { price: number; change: number; changePct: number; prevClose: number; high: number; low: number; time: number };

/** Finnhub's /quote shape: c current, d change, dp change %, h/l day range, pc previous close, t unix seconds. */
export function normalizeQuote(etf: Etf, raw: unknown): EtfQuote | null {
  const q = (raw ?? {}) as Record<string, unknown>;
  const n = (k: string) => (typeof q[k] === "number" && Number.isFinite(q[k]) ? (q[k] as number) : null);
  const price = n("c");
  const prevClose = n("pc");
  // Unknown symbols come back as all zeros
  if (!price || !prevClose) return null;
  const change = n("d") ?? price - prevClose;
  const changePct = n("dp") ?? (change / prevClose) * 100;
  return { ...etf, price, prevClose, change, changePct: Math.round(changePct * 100) / 100, high: n("h") ?? price, low: n("l") ?? price, time: n("t") ?? 0 };
}

// ---- Tile colour ----
// Diverging from a neutral grey: ice blue for up, red for down, full strength at ±FULL_AT %.
// A fixed scale (not relative to the day) so a quiet day looks quiet.
export const FULL_AT = 2;
const MID = [0x2b, 0x2e, 0x31];
const UP = [0x00, 0x9c, 0xeb];
const DOWN = [0xff, 0x5a, 0x6a];
const DARK_TEXT = "#05080c";
const LIGHT_TEXT = "#ffffff";

const toLinear = (c: number) => { const s = c / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
const toSrgb = (l: number) => Math.round(255 * (l <= 0.0031308 ? 12.92 * l : 1.055 * l ** (1 / 2.4) - 0.055));
const luminance = (rgb: number[]) => 0.2126 * toLinear(rgb[0]) + 0.7152 * toLinear(rgb[1]) + 0.0722 * toLinear(rgb[2]);
const contrast = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
const hex = (rgb: number[]) => "#" + rgb.map((v) => v.toString(16).padStart(2, "0")).join("");

/** Background for a % change, and whichever of white or near-black reads better on it. */
export function tileColor(changePct: number): { bg: string; fg: string; strength: number } {
  const strength = Math.min(1, Math.abs(changePct) / FULL_AT);
  const pole = changePct >= 0 ? UP : DOWN;
  // Mix in linear light so the ramp brightens evenly
  const rgb = MID.map((m, i) => toSrgb(toLinear(m) + (toLinear(pole[i]) - toLinear(m)) * strength));
  const L = luminance(rgb);
  const fg = contrast(L, 1) >= contrast(L, luminance([5, 8, 12])) ? LIGHT_TEXT : DARK_TEXT;
  return { bg: hex(rgb), fg, strength };
}

/** Groups in display order; sectors sorted best to worst so leadership reads left to right. */
export function groupQuotes(quotes: EtfQuote[]): [EtfGroup, EtfQuote[]][] {
  const groups: EtfGroup[] = ["Indexes", "Sectors", "Semis and cross-asset"];
  return groups.map((g) => {
    const qs = quotes.filter((q) => q.group === g);
    return [g, g === "Sectors" ? [...qs].sort((a, b) => b.changePct - a.changePct) : qs] as [EtfGroup, EtfQuote[]];
  }).filter(([, qs]) => qs.length > 0);
}

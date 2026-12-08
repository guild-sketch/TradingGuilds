import { parseNtTime } from "./ninjatrader";

// Server components render in UTC on Vercel, so dates are formatted in an explicit zone.
// Set NEXT_PUBLIC_TIMEZONE to change it (any IANA name, e.g. America/Chicago).
export const APP_TIMEZONE = process.env.NEXT_PUBLIC_TIMEZONE || "America/Phoenix";

export const fmtDateTime = (iso: string, opts: Intl.DateTimeFormatOptions = { dateStyle: "short", timeStyle: "short" }) =>
  new Date(iso).toLocaleString("en-US", { ...opts, timeZone: APP_TIMEZONE });

/** "2026-12-08" + "start" | "end" → ISO instant at that local day boundary. */
export const dayBoundary = (ymd: string, edge: "start" | "end") => {
  const [y, m, d] = ymd.split("-").map(Number);
  return parseNtTime(`${m}/${d}/${y} ${edge === "start" ? "0:00:00" : "23:59:59"}`, APP_TIMEZONE);
};

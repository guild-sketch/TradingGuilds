import { createClient } from "@/lib/supabase/server";
import { resultFor, type TradeRow } from "@/lib/trades";
import { TRADE_SELECT } from "@/lib/journal-data";

const esc = (v: unknown) => {
  if (v == null) return "";
  const s = Array.isArray(v) ? v.join("; ") : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export async function GET() {
  const supabase = await createClient();
  const { data, error } = await supabase.from("trades").select(TRADE_SELECT).order("entry_time");
  if (error) return new Response("Export failed", { status: 500 });

  const header = [
    "entry_time", "instrument", "direction", "contracts", "entry_price", "stop_price", "target_price",
    "exit_1_price", "exit_1_contracts", "exit_2_price", "exit_2_contracts", "exit_3_price", "exit_3_contracts",
    "fees", "gross_pnl", "net_pnl", "r_multiple", "htf_bias", "timeframe_pair", "session", "entry_candle",
    "followed_plan", "emotions", "mistakes", "is_backtest", "source", "notes",
  ];
  const lines = [header.join(",")];
  for (const t of (data ?? []) as TradeRow[]) {
    const r = resultFor(t);
    const ex = [0, 1, 2].flatMap((i) => [t.trade_exits[i]?.exit_price, t.trade_exits[i]?.contracts]);
    lines.push([
      t.entry_time, t.instrument, t.direction, t.contracts, t.entry_price, t.stop_price, t.target_price, ...ex,
      t.fees, r.grossPnl, r.netPnl, r.rMultiple, t.htf_bias, t.timeframe_pair, t.session, t.entry_candle,
      t.followed_plan, t.emotions, t.mistakes, t.is_backtest, (t as unknown as { source?: string }).source, t.notes,
    ].map(esc).join(","));
  }
  return new Response(lines.join("\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="trading-journal-${new Date().toISOString().slice(0, 10)}.csv"`,
    },
  });
}

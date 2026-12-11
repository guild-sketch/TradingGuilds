"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { parseTradePayload } from "@/lib/trades";
import type { ImportedTrade } from "@/lib/ninjatrader";

export type ImportState = { imported: number; duplicates: number; errors: string[] } | null;

const MAX_PER_IMPORT = 500;

export async function importTrades(_: ImportState, formData: FormData): Promise<ImportState> {
  let incoming: ImportedTrade[];
  try {
    incoming = JSON.parse(String(formData.get("trades") ?? "[]"));
    if (!Array.isArray(incoming)) throw new Error();
  } catch {
    return { imported: 0, duplicates: 0, errors: ["Could not read the parsed trades."] };
  }
  if (incoming.length > MAX_PER_IMPORT)
    return { imported: 0, duplicates: 0, errors: [`Import at most ${MAX_PER_IMPORT} trades at a time.`] };

  const supabase = await createClient();
  // The chosen account if it's one of yours (row-level security hides anyone else's), else your first.
  const chosen = String(formData.get("account_id") ?? "");
  const { data: picked } = /^[0-9a-f-]{36}$/i.test(chosen)
    ? await supabase.from("accounts").select("id").eq("id", chosen).maybeSingle()
    : { data: null };
  const { data: first } = picked ? { data: null } : await supabase.from("accounts").select("id").order("created_at").limit(1).maybeSingle();
  const account = picked ?? first;

  const keys = incoming.map((t) => String(t.external_key ?? "")).filter(Boolean);
  const { data: existing } = await supabase.from("trades").select("external_key").in("external_key", keys);
  const seen = new Set((existing ?? []).map((r) => r.external_key));

  const errors: string[] = [];
  const rows: { trade: Record<string, unknown>; exits: { exit_time: string | null; exit_price: number; contracts: number }[] }[] = [];
  let duplicates = 0;
  for (const t of incoming) {
    const key = String(t.external_key ?? "").slice(0, 500);
    if (!key || seen.has(key)) { duplicates++; continue; }
    seen.add(key);
    const parsed = parseTradePayload({ ...t, account_id: account?.id ?? null, checklist: {}, emotions: [], mistakes: [] });
    if (!parsed.ok) { errors.push(`${t.instrument} ${t.entry_time}: ${parsed.errors.join(" ")}`); continue; }
    const { exits, ...trade } = parsed.data;
    rows.push({ trade: { ...trade, source: "ninjatrader", external_key: key }, exits });
  }

  let imported = 0;
  if (rows.length) {
    const { data: inserted, error } = await supabase
      .from("trades").insert(rows.map((r) => r.trade)).select("id, external_key");
    if (error || !inserted) return { imported: 0, duplicates, errors: [...errors, "Import failed: " + (error?.message ?? "unknown")] };
    const idByKey = new Map(inserted.map((r) => [r.external_key, r.id]));
    const exitRows = rows.flatMap((r) => r.exits.map((e) => ({ ...e, trade_id: idByKey.get(r.trade.external_key as string) })));
    if (exitRows.length) {
      const ex = await supabase.from("trade_exits").insert(exitRows);
      if (ex.error) errors.push("Trades imported but some exits failed: " + ex.error.message);
    }
    imported = inserted.length;
  }
  revalidatePath("/journal");
  revalidatePath("/risk");
  return { imported, duplicates, errors };
}

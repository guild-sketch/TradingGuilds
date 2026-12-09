"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { parseTradePayload } from "@/lib/trades";

export type SaveState = { errors: string[] } | null;

export async function saveTrade(_: SaveState, formData: FormData): Promise<SaveState> {
  let raw: unknown;
  try {
    raw = JSON.parse(String(formData.get("payload") ?? "{}"));
  } catch {
    return { errors: ["The form could not be read. Please try again."] };
  }
  const parsed = parseTradePayload(raw);
  if (!parsed.ok) return { errors: parsed.errors };

  const id = formData.get("id") ? String(formData.get("id")) : null;
  const { exits, ...trade } = parsed.data;
  const supabase = await createClient();

  let tradeId = id;
  if (id) {
    const { error } = await supabase.from("trades").update(trade).eq("id", id);
    if (error) return { errors: ["Could not save the trade: " + error.message] };
    const del = await supabase.from("trade_exits").delete().eq("trade_id", id);
    if (del.error) return { errors: ["Could not update exits: " + del.error.message] };
  } else {
    const { data, error } = await supabase.from("trades").insert(trade).select("id").single();
    if (error || !data) return { errors: ["Could not save the trade: " + (error?.message ?? "unknown error")] };
    tradeId = data.id;
  }

  if (exits.length) {
    const { error } = await supabase
      .from("trade_exits")
      .insert(exits.map((e) => ({ ...e, trade_id: tradeId })));
    if (error) return { errors: ["Trade saved, but the exits failed: " + error.message] };
  }

  revalidatePath("/journal");
  redirect(`/journal/${tradeId}`);
}

export async function deleteTrade(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const supabase = await createClient();
  // Remove the trade's screenshot files too; their rows cascade with the trade.
  const { data: shots } = await supabase.from("trade_screenshots").select("storage_path").eq("trade_id", id);
  if (shots?.length) await supabase.storage.from("screenshots").remove(shots.map((s) => s.storage_path));
  const { data: t } = await supabase.from("trades").select("backtest_session_id").eq("id", id).maybeSingle();
  await supabase.from("trades").delete().eq("id", id);
  revalidatePath("/journal");
  // A trade from a backtest session goes back to its session; anything else to the journal.
  const session = (t as { backtest_session_id?: string | null } | null)?.backtest_session_id;
  if (session) {
    revalidatePath(`/backtest/${session}`);
    redirect(`/backtest/${session}`);
  }
  redirect("/journal");
}

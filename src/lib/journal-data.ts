import { createClient } from "@/lib/supabase/server";
import type { TradeRow } from "@/lib/trades";

export const TRADE_SELECT = "*, trade_exits(id, exit_time, exit_price, contracts)";

export async function loadFormData() {
  const supabase = await createClient();
  const [{ data: items }, { data: accounts }, { data: claims }] = await Promise.all([
    supabase.from("checklist_items").select("id, label").eq("active", true).order("position"),
    supabase.from("accounts").select("id, name").order("created_at"),
    supabase.auth.getClaims(),
  ]);
  return {
    supabase,
    checklistItems: items ?? [],
    accounts: accounts ?? [],
    email: claims?.claims?.email as string | undefined,
  };
}

export type { TradeRow };

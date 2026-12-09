import { createClient } from "@/lib/supabase/server";
import type { TradeRow } from "@/lib/trades";

export const TRADE_SELECT = "*, trade_exits(id, exit_time, exit_price, contracts)";

export async function loadFormData() {
  const supabase = await createClient();
  const [{ data: items }, { data: accounts }, { data: claims }, { data: playbook }] = await Promise.all([
    supabase.from("checklist_items").select("id, label").eq("active", true).order("position"),
    supabase.from("accounts").select("id, name").order("created_at"),
    supabase.auth.getClaims(),
    supabase.from("playbooks").select("max_risk_per_trade").maybeSingle(),
  ]);
  return {
    supabase,
    checklistItems: items ?? [],
    accounts: accounts ?? [],
    email: claims?.claims?.email as string | undefined,
    /** The playbook's per-trade risk cap in dollars, if Stryder has set one. */
    maxRisk: playbook?.max_risk_per_trade != null ? Number(playbook.max_risk_per_trade) : null,
  };
}

export type { TradeRow };

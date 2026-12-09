import type { SupabaseClient } from "@supabase/supabase-js";
import type { Limits } from "./review";

const num = (v: unknown) => (v == null ? null : Number(v));

/** Playbook limits and checklist labels (archived rules included), for the rule-break checks. */
export async function loadReviewContext(supabase: SupabaseClient) {
  const [{ data: pb }, { data: items }] = await Promise.all([
    supabase.from("playbooks").select("max_risk_per_trade, max_daily_loss, max_trades_per_day").maybeSingle(),
    supabase.from("checklist_items").select("id, label"),
  ]);
  const limits: Limits | null = pb
    ? { max_risk_per_trade: num(pb.max_risk_per_trade), max_daily_loss: num(pb.max_daily_loss), max_trades_per_day: num(pb.max_trades_per_day) }
    : null;
  const labels: Record<string, string> = Object.fromEntries((items ?? []).map((i) => [i.id as string, i.label as string]));
  return { limits, labels };
}

export type ReviewRow = {
  day: string;
  bias: "bullish" | "bearish" | "neutral" | null;
  readiness: number | null;
  key_levels: string | null;
  plan: string | null;
  went_well: string | null;
  to_improve: string | null;
  lesson: string | null;
  grade: "A" | "B" | "C" | "D" | "F" | null;
};

export const hasPlan = (r: ReviewRow | undefined) => !!r && !!(r.bias || r.readiness || r.key_levels || r.plan);
export const hasReview = (r: ReviewRow | undefined) => !!r && !!(r.went_well || r.to_improve || r.lesson || r.grade);

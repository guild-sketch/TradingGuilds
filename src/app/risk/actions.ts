"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { isDate } from "@/lib/backtest";
import { DRAWDOWN_TYPES, PHASES } from "@/lib/prop";
import { createClient } from "@/lib/supabase/server";

/** `values` echoes what was typed, so a form that failed validation can show it again. */
export type AccountState = { errors?: string[]; ok?: boolean; values?: Record<string, string> } | null;

const ACCOUNT_FIELDS = [
  "name", "firm", "platform", "phase", "starting_balance", "profit_target", "max_loss", "drawdown_type", "drawdown_locks",
  "daily_loss_limit", "consistency_pct", "max_contracts", "close_by", "fee_per_contract",
  "payout_days", "payout_day_min", "payout_buffer", "payout_max", "rules_source", "rules_checked_on",
] as const;

const UUID = /^[0-9a-f-]{36}$/i;
const echo = (fd: FormData) => Object.fromEntries(ACCOUNT_FIELDS.map((k) => [k, String(fd.get(k) ?? "")]));
const text = (fd: FormData, k: string, max: number) => String(fd.get(k) ?? "").trim().slice(0, max) || null;

function readAccount(fd: FormData) {
  const errors: string[] = [];
  const money = (k: string, what: string, opts: { zeroOk?: boolean; whole?: boolean } = {}) => {
    const raw = String(fd.get(k) ?? "").replace(/[$,\s]/g, "");
    if (!raw) return null;
    const n = Number(raw);
    if (!Number.isFinite(n) || n < 0 || (!opts.zeroOk && n === 0)) { errors.push(`${what} must be a number above zero.`); return null; }
    if (opts.whole && !Number.isInteger(n)) { errors.push(`${what} must be a whole number.`); return null; }
    if (n > 100_000_000) { errors.push(`${what} is too large.`); return null; }
    return n;
  };

  const name = text(fd, "name", 80);
  if (!name) errors.push("Give the account a name.");
  const phase = PHASES.find((p) => p.value === fd.get("phase"))?.value ?? "personal";
  const starting_balance = money("starting_balance", "Starting balance");
  const profit_target = money("profit_target", "Profit target");
  const max_loss = money("max_loss", "Max loss");
  const ddRaw = String(fd.get("drawdown_type") ?? "");
  const drawdown_type = DRAWDOWN_TYPES.find((d) => d.value === ddRaw)?.value ?? null;
  const daily_loss_limit = money("daily_loss_limit", "Daily loss limit");
  const consistency_pct = money("consistency_pct", "Consistency rule");
  if (consistency_pct != null && consistency_pct > 100) errors.push("Consistency rule is a percent, at most 100.");
  const max_contracts = money("max_contracts", "Max contracts", { whole: true });
  const closeRaw = String(fd.get("close_by") ?? "");
  const close_by = /^([01]\d|2[0-3]):[0-5]\d$/.test(closeRaw) ? closeRaw : null;
  if (closeRaw && !close_by) errors.push("Close-by time must look like 15:55.");
  const fee_per_contract = money("fee_per_contract", "Fees per contract", { zeroOk: true });
  const payout_days = money("payout_days", "Payout days", { whole: true });
  const payout_day_min = money("payout_day_min", "Minimum profit per payout day", { zeroOk: true });
  const payout_buffer = money("payout_buffer", "Payout buffer", { zeroOk: true });
  const payout_max = money("payout_max", "Max payout");

  if (max_loss != null && starting_balance == null) errors.push("A max loss needs a starting balance to measure from.");
  if (drawdown_type && max_loss == null) errors.push("Choose a max-loss type only when the account has a max loss.");
  if (max_loss != null && starting_balance != null && max_loss >= starting_balance) errors.push("Max loss must be less than the starting balance.");

  const checked = String(fd.get("rules_checked_on") ?? "");
  const source = text(fd, "rules_source", 300);
  return {
    errors,
    row: {
      name,
      firm: text(fd, "firm", 80),
      platform: text(fd, "platform", 60),
      phase,
      starting_balance,
      profit_target,
      max_loss,
      drawdown_type: max_loss != null ? drawdown_type ?? "static" : null,
      drawdown_locks: max_loss != null && drawdown_type !== "static" && fd.get("drawdown_locks") === "on",
      daily_loss_limit,
      consistency_pct,
      max_contracts,
      close_by,
      fee_per_contract,
      payout_days,
      payout_day_min,
      payout_buffer,
      payout_max,
      rules_source: source && /^https:\/\//.test(source) ? source : null,
      rules_checked_on: isDate(checked) ? checked : null,
    },
  };
}

export async function createAccount(_: AccountState, fd: FormData): Promise<AccountState> {
  const { errors, row } = readAccount(fd);
  if (errors.length) return { errors, values: echo(fd) };
  const supabase = await createClient();
  const { data, error } = await supabase.from("accounts").insert(row).select("id").single();
  if (error || !data) return { errors: ["Could not create the account: " + (error?.message ?? "unknown error")], values: echo(fd) };
  revalidatePath("/risk");
  redirect(`/risk/${data.id}`);
}

export async function updateAccount(_: AccountState, fd: FormData): Promise<AccountState> {
  const id = String(fd.get("id") ?? "");
  if (!UUID.test(id)) return { errors: ["Unknown account."] };
  const { errors, row } = readAccount(fd);
  if (errors.length) return { errors, values: echo(fd) };
  const supabase = await createClient();
  const { error } = await supabase.from("accounts").update(row).eq("id", id);
  if (error) return { errors: ["Could not save: " + error.message], values: echo(fd) };
  revalidatePath(`/risk/${id}`);
  revalidatePath("/risk");
  return { ok: true };
}

/** Deletes an account. Its trades stay in the journal, with no account. The last account can't go. */
export async function deleteAccount(fd: FormData) {
  const id = String(fd.get("id") ?? "");
  if (!UUID.test(id)) return;
  const supabase = await createClient();
  const { count } = await supabase.from("accounts").select("id", { count: "exact", head: true });
  if ((count ?? 0) <= 1) return;
  await supabase.from("accounts").delete().eq("id", id);
  revalidatePath("/risk");
  revalidatePath("/journal");
  redirect("/risk");
}

"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { isDate } from "@/lib/backtest";
import { createClient } from "@/lib/supabase/server";
import { parseTradePayload } from "@/lib/trades";

/** `values` echoes what was typed, so a form that failed validation can show it again. */
export type SessionState = { errors?: string[]; ok?: boolean; values?: Record<string, string> } | null;
export type LogState = { errors?: string[]; savedId?: string; savedR?: number | null; at?: string } | null;

const SESSION_FIELDS = ["name", "hypothesis", "instrument", "period_start", "period_end", "replay_tool", "status", "conclusion"];
const echo = (fd: FormData) => Object.fromEntries(SESSION_FIELDS.map((k) => [k, String(fd.get(k) ?? "")]));
const text = (fd: FormData, k: string, max = 5000) => String(fd.get(k) ?? "").trim().slice(0, max) || null;
const UUID = /^[0-9a-f-]{36}$/i;

function readSession(fd: FormData) {
  const errors: string[] = [];
  const name = text(fd, "name", 120);
  if (!name) errors.push("Give the session a name.");
  const date = (k: string, what: string) => {
    const v = String(fd.get(k) ?? "");
    if (!v) return null;
    if (isDate(v)) return v;
    errors.push(`The ${what} date isn't a real date.`);
    return null;
  };
  const period_start = date("period_start", "start");
  const period_end = date("period_end", "end");
  if (period_start && period_end && period_end < period_start) errors.push("The end date is before the start date.");
  const instrument = fd.get("instrument");
  return {
    errors,
    row: {
      name,
      hypothesis: text(fd, "hypothesis"),
      instrument: instrument === "MES" || instrument === "MNQ" ? instrument : null,
      period_start,
      period_end,
      replay_tool: text(fd, "replay_tool", 60),
      status: fd.get("status") === "done" ? "done" : "open",
      conclusion: text(fd, "conclusion"),
    },
  };
}

export async function createSession(_: SessionState, fd: FormData): Promise<SessionState> {
  const { errors, row } = readSession(fd);
  if (errors.length) return { errors, values: echo(fd) };
  const supabase = await createClient();
  const { data, error } = await supabase.from("backtest_sessions").insert(row).select("id").single();
  if (error || !data) return { errors: ["Could not create the session: " + (error?.message ?? "unknown error")], values: echo(fd) };
  revalidatePath("/backtest");
  redirect(`/backtest/${data.id}`);
}

export async function updateSession(_: SessionState, fd: FormData): Promise<SessionState> {
  const id = String(fd.get("id") ?? "");
  if (!UUID.test(id)) return { errors: ["Unknown session."] };
  const { errors, row } = readSession(fd);
  if (errors.length) return { errors, values: echo(fd) };
  const supabase = await createClient();
  const { error } = await supabase.from("backtest_sessions").update(row).eq("id", id);
  if (error) return { errors: ["Could not save: " + error.message], values: echo(fd) };
  revalidatePath(`/backtest/${id}`);
  revalidatePath("/backtest");
  return { ok: true };
}

/** Deletes a session and, through the database, every trade in it. Screenshot files go too. */
export async function deleteSession(fd: FormData) {
  const id = String(fd.get("id") ?? "");
  if (!UUID.test(id)) return;
  const supabase = await createClient();
  const { data: trades } = await supabase.from("trades").select("id").eq("backtest_session_id", id);
  const ids = (trades ?? []).map((t) => t.id);
  if (ids.length) {
    const { data: shots } = await supabase.from("trade_screenshots").select("storage_path").in("trade_id", ids);
    if (shots?.length) await supabase.storage.from("screenshots").remove(shots.map((s) => s.storage_path));
  }
  await supabase.from("backtest_sessions").delete().eq("id", id);
  revalidatePath("/backtest");
  redirect("/backtest");
}

/** The fast logger: one setup per submit, measured in R, kept inside its session. */
export async function logBacktestTrade(_: LogState, fd: FormData): Promise<LogState> {
  const sessionId = String(fd.get("session_id") ?? "");
  if (!UUID.test(sessionId)) return { errors: ["Unknown session."] };
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(String(fd.get("payload") ?? "{}"));
  } catch {
    return { errors: ["The form could not be read. Please try again."] };
  }
  const parsed = parseTradePayload({ ...raw, is_backtest: true });
  if (!parsed.ok) return { errors: parsed.errors };
  const { exits, ...trade } = parsed.data;
  if (trade.stop_price == null) return { errors: ["Add a stop, so the result can be measured in R."] };

  const supabase = await createClient();
  const { data: session } = await supabase.from("backtest_sessions").select("instrument").eq("id", sessionId).maybeSingle();
  if (!session) return { errors: ["This session no longer exists."] };
  if (session.instrument && session.instrument !== trade.instrument)
    return { errors: [`This session is for ${session.instrument} only.`] };

  const { data, error } = await supabase
    .from("trades").insert({ ...trade, backtest_session_id: sessionId }).select("id").single();
  if (error || !data) return { errors: ["Could not save: " + (error?.message ?? "unknown error")] };
  if (exits.length) {
    const ex = await supabase.from("trade_exits").insert(exits.map((e) => ({ ...e, trade_id: data.id })));
    if (ex.error) return { errors: ["Saved, but the exit failed: " + ex.error.message], savedId: data.id };
  }

  const risk = Math.abs(trade.entry_price - trade.stop_price);
  const sign = trade.direction === "long" ? 1 : -1;
  const savedR = exits.length ? Math.round(((sign * (exits[0].exit_price - trade.entry_price)) / risk) * 100) / 100 : null;
  revalidatePath(`/backtest/${sessionId}`);
  revalidatePath("/backtest");
  return { savedId: data.id, savedR, at: new Date().toISOString() };
}

/** Undo for the logger: removes one trade from a session without leaving the page. */
export async function removeBacktestTrade(fd: FormData) {
  const id = String(fd.get("id") ?? "");
  const sessionId = String(fd.get("session_id") ?? "");
  if (!UUID.test(id) || !UUID.test(sessionId)) return;
  const supabase = await createClient();
  const { data: shots } = await supabase.from("trade_screenshots").select("storage_path").eq("trade_id", id);
  if (shots?.length) await supabase.storage.from("screenshots").remove(shots.map((s) => s.storage_path));
  await supabase.from("trades").delete().eq("id", id).eq("backtest_session_id", sessionId);
  revalidatePath(`/backtest/${sessionId}`);
  revalidatePath("/backtest");
}

/** Removes an uploaded market-data file and its record. */
export async function deleteBarSet(fd: FormData) {
  const id = String(fd.get("id") ?? "");
  if (!UUID.test(id)) return;
  const supabase = await createClient();
  const { data } = await supabase.from("bar_sets").select("storage_path").eq("id", id).maybeSingle();
  if (data?.storage_path) await supabase.storage.from("market-data").remove([data.storage_path]);
  await supabase.from("bar_sets").delete().eq("id", id);
  revalidatePath("/backtest/data");
}

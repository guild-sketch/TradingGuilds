"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

export type PlaybookState = { error?: string; ok?: boolean } | null;

const TEXT_FIELDS = ["setup", "entry_rules", "invalidation", "management", "sessions", "no_trade"] as const;

function positive(v: FormDataEntryValue | null, label: string, int = false): { value: number | null } | { error: string } {
  const s = String(v ?? "").replace(/[$,\s]/g, "");
  if (!s) return { value: null };
  const n = Number(s);
  if (!Number.isFinite(n) || n <= 0 || (int && !Number.isInteger(n))) return { error: `${label} must be ${int ? "a whole number" : "a number"} above zero, or blank.` };
  return { value: n };
}

export async function savePlaybook(_: PlaybookState, fd: FormData): Promise<PlaybookState> {
  const row: Record<string, unknown> = { name: String(fd.get("name") ?? "").trim().slice(0, 80) || "My playbook" };
  for (const f of TEXT_FIELDS) {
    const v = String(fd.get(f) ?? "").trim().slice(0, 10000);
    row[f] = v || null;
  }
  const limits: [string, string, boolean][] = [
    ["max_risk_per_trade", "Max risk per trade", false],
    ["max_daily_loss", "Max daily loss", false],
    ["max_trades_per_day", "Max trades per day", true],
  ];
  for (const [key, label, int] of limits) {
    const r = positive(fd.get(key), label, int);
    if ("error" in r) return { error: r.error };
    row[key] = r.value;
  }
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const uid = data?.claims?.sub;
  if (!uid) return { error: "You're signed out." };
  const { error } = await supabase.from("playbooks").upsert({ user_id: uid, ...row });
  if (error) return { error: "Could not save: " + error.message };
  revalidatePath("/playbook");
  return { ok: true };
}

// ---- Checklist (the entry rules shown on the trade form) ----

async function activeItems() {
  const supabase = await createClient();
  const { data } = await supabase.from("checklist_items").select("id, position").eq("active", true).order("position");
  return { supabase, items: data ?? [] };
}

export async function addChecklistItem(label: string) {
  const clean = label.trim().slice(0, 200);
  if (!clean) return;
  const { supabase, items } = await activeItems();
  const next = items.reduce((m, i) => Math.max(m, i.position), 0) + 1;
  await supabase.from("checklist_items").insert({ label: clean, position: next });
  revalidatePath("/playbook");
}

export async function renameChecklistItem(id: string, label: string) {
  const clean = label.trim().slice(0, 200);
  if (!clean) return;
  const supabase = await createClient();
  await supabase.from("checklist_items").update({ label: clean }).eq("id", id);
  revalidatePath("/playbook");
}

export async function moveChecklistItem(id: string, dir: -1 | 1) {
  const { supabase, items } = await activeItems();
  const i = items.findIndex((x) => x.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= items.length) return;
  // Renumber 1..n with the two swapped, so positions stay tidy
  const order = items.map((x) => x.id);
  [order[i], order[j]] = [order[j], order[i]];
  await Promise.all(order.map((oid, k) => supabase.from("checklist_items").update({ position: k + 1 }).eq("id", oid)));
  revalidatePath("/playbook");
}

/** Removing hides the item from new trades but keeps it on trades already logged. */
export async function archiveChecklistItem(id: string) {
  const supabase = await createClient();
  await supabase.from("checklist_items").update({ active: false }).eq("id", id);
  revalidatePath("/playbook");
}

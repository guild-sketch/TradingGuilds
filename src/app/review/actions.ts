"use server";

import { revalidatePath } from "next/cache";
import { isYmd } from "@/lib/review";
import { createClient } from "@/lib/supabase/server";

export type ReviewState = { error?: string; savedAt?: string } | null;

const text = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim().slice(0, 5000) || null;
const oneOf = <T extends string>(v: FormDataEntryValue | null, allowed: readonly T[]) =>
  allowed.includes(v as T) ? (v as T) : null;

/** Saves one half of a day's review. The other half is left as it was. */
export async function saveReview(_: ReviewState, fd: FormData): Promise<ReviewState> {
  const day = String(fd.get("day") ?? "");
  if (!isYmd(day)) return { error: "Unknown day." };
  const part = fd.get("part");
  let row: Record<string, unknown>;
  if (part === "pre") {
    const readiness = Number(fd.get("readiness"));
    row = {
      bias: oneOf(fd.get("bias"), ["bullish", "bearish", "neutral"] as const),
      readiness: Number.isInteger(readiness) && readiness >= 1 && readiness <= 5 ? readiness : null,
      key_levels: text(fd, "key_levels"),
      plan: text(fd, "plan"),
    };
  } else if (part === "post") {
    row = {
      went_well: text(fd, "went_well"),
      to_improve: text(fd, "to_improve"),
      lesson: text(fd, "lesson"),
      grade: oneOf(fd.get("grade"), ["A", "B", "C", "D", "F"] as const),
    };
  } else {
    return { error: "Unknown form." };
  }
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const uid = data?.claims?.sub;
  if (!uid) return { error: "You're signed out." };
  const { error } = await supabase.from("daily_reviews").upsert({ user_id: uid, day, ...row }, { onConflict: "user_id,day" });
  if (error) return { error: "Could not save: " + error.message };
  revalidatePath(`/review/${day}`);
  revalidatePath("/review");
  return { savedAt: new Date().toISOString() };
}

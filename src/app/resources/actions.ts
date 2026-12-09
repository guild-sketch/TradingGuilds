"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { channelRef, videoId } from "@/lib/youtube";

export type FormState = { error?: string; ok?: boolean } | null;

const clean = (v: FormDataEntryValue | null, max: number) => {
  const s = String(v ?? "").trim().slice(0, max);
  return s === "" ? null : s;
};

function kindFor(url: string): "video" | "channel" | "link" {
  if (videoId(url)) return "video";
  if (channelRef(url)) return "channel";
  return "link";
}

function readResource(fd: FormData): { error: string } | { row: Record<string, unknown> } {
  const url = clean(fd.get("url"), 500);
  if (!url || !/^https:\/\/[^\s]+$/.test(url)) return { error: "Enter a full https:// link." };
  const kind = kindFor(url);
  const title = clean(fd.get("title"), 200);
  if (kind === "link" && !title) return { error: "Give the link a title." };
  return {
    row: {
      url, kind, title,
      author: clean(fd.get("author"), 100),
      topic: clean(fd.get("topic"), 60) ?? "General",
      note: clean(fd.get("note"), 1000),
      position: Number(fd.get("position")) || 0,
    },
  };
}

export async function saveResource(_: FormState, fd: FormData): Promise<FormState> {
  const parsed = readResource(fd);
  if ("error" in parsed) return { error: parsed.error };
  const supabase = await createClient();
  const id = clean(fd.get("id"), 36);
  const { error } = id
    ? await supabase.from("resources").update(parsed.row).eq("id", id)
    : await supabase.from("resources").insert(parsed.row);
  if (error) return { error: "Could not save: " + error.message };
  revalidatePath("/resources");
  return { ok: true };
}

export async function deleteResource(fd: FormData) {
  const supabase = await createClient();
  await supabase.from("resources").delete().eq("id", String(fd.get("id")));
  revalidatePath("/resources");
}

export async function saveTerm(_: FormState, fd: FormData): Promise<FormState> {
  const term = clean(fd.get("term"), 80);
  const definition = clean(fd.get("definition"), 1500);
  if (!term || !definition) return { error: "Enter both the term and its definition." };
  const supabase = await createClient();
  const id = clean(fd.get("id"), 36);
  const row = { term, definition, position: Number(fd.get("position")) || 0 };
  const { error } = id
    ? await supabase.from("glossary_terms").update(row).eq("id", id)
    : await supabase.from("glossary_terms").insert(row);
  if (error) return { error: "Could not save: " + error.message };
  revalidatePath("/resources");
  return { ok: true };
}

export async function deleteTerm(fd: FormData) {
  const supabase = await createClient();
  await supabase.from("glossary_terms").delete().eq("id", String(fd.get("id")));
  revalidatePath("/resources");
}

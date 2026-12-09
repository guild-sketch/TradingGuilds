import type { SupabaseClient } from "@supabase/supabase-js";

/** Attach 1-hour signed URLs to rows that point at files in the private screenshots bucket. */
export async function withSignedUrls<T extends { storage_path: string }>(
  supabase: SupabaseClient,
  rows: T[],
): Promise<(T & { url: string | null })[]> {
  if (!rows.length) return [];
  const { data } = await supabase.storage.from("screenshots").createSignedUrls(rows.map((r) => r.storage_path), 60 * 60);
  const byPath = new Map((data ?? []).map((s) => [s.path, s.signedUrl]));
  return rows.map((r) => ({ ...r, url: byPath.get(r.storage_path) ?? null }));
}

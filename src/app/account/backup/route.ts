import { createClient } from "@/lib/supabase/server";

// Every table that holds a member's own rows. Row-level security limits each query to the
// signed-in member, so this can never include anyone else's data.
const TABLES = [
  "accounts", "trades", "trade_exits", "trade_screenshots", "checklist_items", "playbooks",
  "playbook_examples", "daily_reviews", "backtest_sessions", "bar_sets",
] as const;

/** A JSON copy of everything the signed-in member has stored. Files are listed by path. */
export async function GET() {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims) return new Response("Sign in first", { status: 401 });

  const tables: Record<string, unknown[]> = {};
  for (const t of TABLES) {
    const { data, error } = await supabase.from(t).select("*");
    if (error) return new Response(`Backup failed while reading ${t}. Please try again.`, { status: 500 });
    tables[t] = data ?? [];
  }
  const backup = {
    site: "Trading Guild",
    exported_at: new Date().toISOString(),
    account: { email: claims.claims.email ?? null, id: claims.claims.sub },
    note: "Screenshots and bar files are listed by their storage path in trade_screenshots, playbook_examples and bar_sets. Download them from the site.",
    tables,
  };
  return new Response(JSON.stringify(backup, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="trading-guild-backup-${new Date().toISOString().slice(0, 10)}.json"`,
      "Cache-Control": "no-store",
    },
  });
}

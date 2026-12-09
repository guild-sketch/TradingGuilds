import type { Metadata } from "next";
import { Suspense } from "react";
import { ChecklistEditor } from "@/components/ChecklistEditor";
import { Nav } from "@/components/Nav";
import { PlaybookEditor, RiskLimits, type Playbook } from "@/components/PlaybookEditor";
import { Screenshots } from "@/components/Screenshots";
import { withSignedUrls } from "@/lib/storage";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Playbook · Trading Guild" };

const BLANK: Playbook = {
  name: "My playbook", setup: null, entry_rules: null, invalidation: null, management: null, sessions: null, no_trade: null,
  max_risk_per_trade: null, max_daily_loss: null, max_trades_per_day: null, updated_at: null,
};

export default function PlaybookPage() {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 p-6">
      <Suspense fallback={<p className="text-subtle">Loading…</p>}>
        <PlaybookBody />
      </Suspense>
    </main>
  );
}

async function PlaybookBody() {
  const supabase = await createClient();
  const [{ data: claims }, { data: pb }, { data: items }, { data: exRows }] = await Promise.all([
    supabase.auth.getClaims(),
    supabase.from("playbooks").select("*").maybeSingle(),
    supabase.from("checklist_items").select("id, label").eq("active", true).order("position"),
    supabase.from("playbook_examples").select("id, storage_path, caption").order("created_at"),
  ]);
  const playbook = (pb as Playbook | null) ?? BLANK;
  const examples = await withSignedUrls(supabase, exRows ?? []);

  return (
    <>
      <Nav email={claims?.claims?.email as string | undefined} />
      <div className="mb-10">
        <h1 className="text-3xl font-bold tracking-wider">Playbook</h1>
        <p className="mt-2 text-muted">{playbook.name}. Private to you.</p>
      </div>
      <div className="grid gap-10 lg:grid-cols-[3fr_2fr]">
        <PlaybookEditor playbook={playbook} />
        <aside className="space-y-6">
          <RiskLimits playbook={playbook} />
          <ChecklistEditor items={items ?? []} />
        </aside>
      </div>
      <div className="mt-14">
        <Screenshots title="A+ examples" table="playbook_examples" folder="playbook" shots={examples} captions />
      </div>
    </>
  );
}

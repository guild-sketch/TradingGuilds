import { Suspense } from "react";
import { notFound } from "next/navigation";
import { Nav } from "@/components/Nav";
import { TradeForm } from "@/components/TradeForm";
import { Screenshots } from "@/components/Screenshots";
import { fmtDateTime } from "@/lib/time";
import { deleteTrade } from "@/app/journal/actions";
import { loadFormData, TRADE_SELECT, type TradeRow } from "@/lib/journal-data";

export default function TradePage({ params }: PageProps<"/journal/[id]">) {
  return (
    <main className="mx-auto w-full max-w-5xl flex-1 p-6">
      <Suspense fallback={<p className="text-subtle">Loading…</p>}>
        <Trade params={params} />
      </Suspense>
    </main>
  );
}

async function Trade({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, checklistItems, accounts, email } = await loadFormData();
  const { data } = await supabase.from("trades").select(TRADE_SELECT).eq("id", id).maybeSingle();
  if (!data) notFound();
  const trade = data as TradeRow;

  const { data: shotRows } = await supabase
    .from("trade_screenshots").select("id, storage_path").eq("trade_id", id).order("created_at");
  const paths = (shotRows ?? []).map((s) => s.storage_path);
  const { data: signed } = paths.length
    ? await supabase.storage.from("screenshots").createSignedUrls(paths, 60 * 60)
    : { data: [] };
  const urlByPath = new Map((signed ?? []).map((s) => [s.path, s.signedUrl]));
  const shots = (shotRows ?? []).map((s) => ({ ...s, url: urlByPath.get(s.storage_path) ?? null }));

  return (
    <>
      <Nav email={email} />
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-xl font-semibold tracking-wider">
          {trade.instrument} {trade.direction} · {fmtDateTime(trade.entry_time, { dateStyle: "medium", timeStyle: "short" })}
        </h1>
        <form action={deleteTrade}>
          <input type="hidden" name="id" value={trade.id} />
          <button className="text-sm text-subtle hover:text-loss">Delete trade</button>
        </form>
      </div>
      <div className="space-y-10">
        <Screenshots tradeId={trade.id} shots={shots} />
        <TradeForm trade={trade} checklistItems={checklistItems} accounts={accounts} />
      </div>
    </>
  );
}

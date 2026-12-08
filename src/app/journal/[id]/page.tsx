import { Suspense } from "react";
import { notFound } from "next/navigation";
import { Nav } from "@/components/Nav";
import { TradeForm } from "@/components/TradeForm";
import { deleteTrade } from "@/app/journal/actions";
import { loadFormData, TRADE_SELECT, type TradeRow } from "@/lib/journal-data";

export default function TradePage({ params }: PageProps<"/journal/[id]">) {
  return (
    <main className="mx-auto w-full max-w-5xl flex-1 p-6">
      <Suspense fallback={<p className="text-zinc-500">Loading…</p>}>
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

  return (
    <>
      <Nav email={email} />
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-semibold">
          {trade.instrument} {trade.direction} · {new Date(trade.entry_time).toLocaleString()}
        </h1>
        <form action={deleteTrade}>
          <input type="hidden" name="id" value={trade.id} />
          <button className="text-sm text-zinc-500 hover:text-red-400">Delete trade</button>
        </form>
      </div>
      <TradeForm trade={trade} checklistItems={checklistItems} accounts={accounts} />
    </>
  );
}

import { Suspense } from "react";
import { Nav } from "@/components/Nav";
import { TradeForm } from "@/components/TradeForm";
import { loadFormData } from "@/lib/journal-data";

export default function NewTradePage() {
  return (
    <main className="mx-auto w-full max-w-5xl flex-1 p-6">
      <Suspense fallback={<p className="text-subtle">Loading…</p>}>
        <NewTrade />
      </Suspense>
    </main>
  );
}

async function NewTrade() {
  const { checklistItems, accounts, email, maxRisk } = await loadFormData();
  return (
    <>
      <Nav email={email} />
      <h1 className="mb-8 text-3xl font-bold tracking-wider">Log a trade</h1>
      <TradeForm checklistItems={checklistItems} accounts={accounts} maxRisk={maxRisk} />
    </>
  );
}

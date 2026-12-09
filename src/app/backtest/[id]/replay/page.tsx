import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Nav } from "@/components/Nav";
import { Replay } from "@/components/Replay";
import type { BarSetRow, SessionRow } from "@/lib/backtest";
import { loadFormData } from "@/lib/journal-data";

export const metadata: Metadata = { title: "Bar replay · Trading Guild" };

export default function ReplayPage({ params }: PageProps<"/backtest/[id]/replay">) {
  return (
    <main className="mx-auto w-full max-w-[1600px] flex-1 p-6">
      <Suspense fallback={<p className="text-subtle">Loading…</p>}>
        <ReplayBody params={params} />
      </Suspense>
    </main>
  );
}

async function ReplayBody({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { supabase, checklistItems, email } = await loadFormData();
  const { data: sessionData } = await supabase.from("backtest_sessions").select("*").eq("id", id).maybeSingle();
  if (!sessionData) notFound();
  const session = sessionData as SessionRow;
  let q = supabase.from("bar_sets").select("*").order("first_bar", { ascending: false });
  if (session.instrument) q = q.eq("instrument", session.instrument);
  const { data: sets } = await q;

  return (
    <>
      <Nav email={email} />
      <div className="mb-5 flex flex-wrap items-baseline justify-between gap-3">
        <div>
          <Link href={`/backtest/${session.id}`} className="text-sm text-subtle hover:text-fg">← {session.name}</Link>
          <h1 className="mt-1 text-2xl font-bold tracking-wider">Bar replay</h1>
        </div>
        <Link href="/backtest/data" className="text-sm text-ice-light hover:text-fg">Manage market data</Link>
      </div>
      {session.status === "done" ? (
        <p className="border border-line bg-glass px-5 py-3 text-sm text-muted">This session is marked done. Set it back to “Still logging” to replay into it.</p>
      ) : (
        <Replay sessionId={session.id} barSets={(sets ?? []) as BarSetRow[]} checklistItems={checklistItems} startDay={session.period_start} />
      )}
    </>
  );
}

import { Suspense } from "react";
import { createClient } from "@/lib/supabase/server";

export default function JournalPage() {
  return (
    <main className="mx-auto w-full max-w-5xl flex-1 p-6">
      <Suspense fallback={<p className="text-zinc-500">Loading…</p>}>
        <JournalBody />
      </Suspense>
    </main>
  );
}

async function JournalBody() {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const { count } = await supabase.from("trades").select("*", { count: "exact", head: true });

  return (
    <>
      <header className="mb-8 flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Journal</h1>
        <form action="/auth/signout" method="post">
          <button className="text-sm text-zinc-400 hover:text-zinc-200">
            Sign out {claims?.claims?.email ? `(${claims.claims.email})` : ""}
          </button>
        </form>
      </header>
      <p className="text-zinc-400">{count ?? 0} trades logged. Trade entry arrives in step 1b.</p>
    </>
  );
}

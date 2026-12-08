import { Suspense } from "react";
import { Nav } from "@/components/Nav";
import { ImportForm } from "@/components/ImportForm";
import { createClient } from "@/lib/supabase/server";

export default function ImportPage() {
  return (
    <main className="mx-auto w-full max-w-5xl flex-1 p-6">
      <Suspense fallback={<p className="text-zinc-500">Loading…</p>}>
        <Header />
      </Suspense>
      <h1 className="mb-6 text-2xl font-semibold">Import from NinjaTrader</h1>
      <ImportForm />
    </main>
  );
}

async function Header() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  return <Nav email={data?.claims?.email as string | undefined} />;
}

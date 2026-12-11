import Link from "next/link";
import { Suspense } from "react";
import { Nav } from "@/components/Nav";
import { ImportForm } from "@/components/ImportForm";
import { createClient } from "@/lib/supabase/server";

export default function ImportPage() {
  return (
    <main className="mx-auto w-full max-w-5xl flex-1 p-6">
      <Suspense fallback={<p className="text-subtle">Loading…</p>}>
        <Header />
      </Suspense>
      <Link href="/journal" className="text-sm text-subtle hover:text-fg">← Journal</Link>
      <h1 className="mb-8 mt-2 text-3xl font-bold tracking-wider">Import from NinjaTrader</h1>
      <Suspense fallback={<p className="text-subtle">Loading…</p>}>
        <Form />
      </Suspense>
    </main>
  );
}

async function Form() {
  const supabase = await createClient();
  const { data } = await supabase.from("accounts").select("id, name").order("created_at");
  return <ImportForm accounts={data ?? []} />;
}

async function Header() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  return <Nav email={data?.claims?.email as string | undefined} />;
}

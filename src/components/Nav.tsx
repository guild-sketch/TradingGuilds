import Link from "next/link";

export function Nav({ email }: { email?: string }) {
  return (
    <header className="mb-8 flex items-center justify-between border-b border-zinc-800 pb-4">
      <nav className="flex items-center gap-6">
        <Link href="/journal" className="text-lg font-semibold">Trading Journal</Link>
        <Link href="/journal/new" className="rounded-md bg-emerald-600 px-3 py-1.5 text-sm font-medium hover:bg-emerald-500">
          + Log trade
        </Link>
        <Link href="/journal/import" className="text-sm text-zinc-400 hover:text-zinc-200">Import</Link>
        {/* A plain link: this is a file download from a route handler, not a page. */}
        <a href="/journal/export" download className="text-sm text-zinc-400 hover:text-zinc-200">Export CSV</a>
      </nav>
      <form action="/auth/signout" method="post">
        <button className="text-sm text-zinc-400 hover:text-zinc-200">Sign out{email ? ` (${email})` : ""}</button>
      </form>
    </header>
  );
}

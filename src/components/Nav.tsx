import Link from "next/link";

const navLink = "font-display text-[11px] font-medium uppercase tracking-[0.18em] text-muted transition-colors hover:text-fg";

export function Nav({ email }: { email?: string }) {
  return (
    <header className="mb-10">
      <div className="flex items-center justify-between pb-4">
        <nav className="flex items-center gap-8">
          <Link href="/journal" className="font-display text-base font-bold uppercase tracking-[0.25em]">
            Trading<span className="text-ice"> Guild</span>
          </Link>
          <Link href="/journal" className={navLink}>Journal</Link>
          <Link href="/journal/import" className={navLink}>Import</Link>
          {/* A plain link: this is a file download from a route handler, not a page. */}
          <a href="/journal/export" download className={navLink}>Export</a>
        </nav>
        <div className="flex items-center gap-6">
          <Link href="/journal/new" className="bg-ice px-4 py-2 font-display text-[11px] font-semibold uppercase tracking-widest transition-colors hover:bg-ice-light">
            + Log trade
          </Link>
          <form action="/auth/signout" method="post">
            <button className="text-xs text-subtle hover:text-fg" title={email}>Sign out</button>
          </form>
        </div>
      </div>
      <div className="glow-rule" />
    </header>
  );
}

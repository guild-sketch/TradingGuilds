import Link from "next/link";
import { NavLink } from "./NavLink";

const plain = "font-display text-[11px] font-medium uppercase tracking-[0.18em] text-muted transition-colors hover:text-fg";

/** Site header. Pass the signed-in user's email; omit it on public pages for visitors. */
export function Nav({ email }: { email?: string }) {
  const signedIn = !!email;
  return (
    <header className="mb-10">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4">
        <nav className="flex flex-wrap items-center gap-x-8 gap-y-2">
          <Link href="/today" className="font-display text-base font-bold uppercase tracking-[0.25em]">
            Trading<span className="text-ice"> Guild</span>
          </Link>
          <NavLink href="/today">Today</NavLink>
          <NavLink href="/resources">Resources</NavLink>
          {signedIn && <NavLink href="/journal">Journal</NavLink>}
          {signedIn && <NavLink href="/playbook">Playbook</NavLink>}
          {signedIn && <NavLink href="/journal/import">Import</NavLink>}
          {/* A plain link: this is a file download from a route handler, not a page. */}
          {signedIn && <a href="/journal/export" download className={plain}>Export</a>}
        </nav>
        <div className="flex items-center gap-6">
          {signedIn ? (
            <>
              <Link href="/journal/new" className="bg-ice px-4 py-2 font-display text-[11px] font-semibold uppercase tracking-widest transition-colors hover:bg-ice-light">
                + Log trade
              </Link>
              <form action="/auth/signout" method="post">
                <button className="text-xs text-subtle hover:text-fg" title={email}>Sign out</button>
              </form>
            </>
          ) : (
            <Link href="/login" className={plain}>Sign in</Link>
          )}
        </div>
      </div>
      <div className="glow-rule" />
    </header>
  );
}

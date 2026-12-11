import Link from "next/link";
import { NavLink } from "./NavLink";

const plain = "font-display text-[11px] font-medium uppercase tracking-[0.18em] text-muted transition-colors hover:text-fg";

/** Site header. Pass the signed-in user's email; omit it on public pages for visitors. */
export function Nav({ email }: { email?: string }) {
  const signedIn = !!email;
  return (
    <header className="mb-10">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4">
        <nav className="flex flex-wrap items-center gap-x-4.5 gap-y-2">
          <Link href="/today" className="font-display text-base font-bold uppercase tracking-[0.25em]">
            Trading<span className="text-ice"> Guild</span>
          </Link>
          <NavLink href="/today">Today</NavLink>
          <NavLink href="/resources">Resources</NavLink>
          {signedIn && <NavLink href="/journal">Journal</NavLink>}
          {signedIn && <NavLink href="/risk">Risk</NavLink>}
          {signedIn && <NavLink href="/review">Review</NavLink>}
          {signedIn && <NavLink href="/stats">Stats</NavLink>}
          {signedIn && <NavLink href="/backtest">Backtest</NavLink>}
          {signedIn && <NavLink href="/playbook">Playbook</NavLink>}
        </nav>
        <div className="flex items-center gap-4">
          {signedIn ? (
            <>
              <Link href="/journal/new" className="bg-ice px-4 py-2 font-display text-[11px] font-semibold uppercase tracking-widest transition-colors hover:bg-ice-light">
                + Log trade
              </Link>
              <Link href="/account" className="text-xs text-subtle hover:text-fg" title={email}>Account</Link>
            </>
          ) : (
            <>
              <Link href="/login" className={plain}>Sign in</Link>
              <Link href="/signup" className="border border-ice/60 px-4 py-2 font-display text-[11px] font-semibold uppercase tracking-widest text-ice-light transition-colors hover:bg-ice hover:text-fg">Join free</Link>
            </>
          )}
        </div>
      </div>
      <div className="glow-rule" />
    </header>
  );
}

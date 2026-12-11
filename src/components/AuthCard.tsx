import Link from "next/link";

export const authInput = "w-full border border-line-strong bg-ink px-3 py-2 outline-none placeholder:text-subtle focus:border-ice";
export const authButton = "w-full bg-ice px-3 py-2.5 font-display text-xs font-semibold uppercase tracking-widest hover:bg-ice-light disabled:opacity-50";
export const authLink = "text-ice-light hover:text-fg";

/** The small centred card the sign-in, sign-up and password pages share. */
export function AuthCard({ subtitle, children, footer }: { subtitle: React.ReactNode; children: React.ReactNode; footer?: React.ReactNode }) {
  return (
    <main className="flex flex-1 items-center justify-center p-6">
      <div className="w-full max-w-sm">
        <div className="space-y-4 border border-line bg-glass p-8 backdrop-blur-md">
          <Link href="/today" className="block text-xl font-bold tracking-[0.25em]">Trading<span className="text-ice"> Guild</span></Link>
          <div className="glow-rule" />
          <div className="text-sm text-muted">{subtitle}</div>
          {children}
        </div>
        {footer && <div className="mt-4 text-center text-sm text-muted">{footer}</div>}
      </div>
    </main>
  );
}

/** A notice from a link, e.g. ?notice=deleted after deleting an account. */
export function Notice({ tone = "info", children }: { tone?: "info" | "error"; children: React.ReactNode }) {
  return <p className={`border p-3 text-sm ${tone === "error" ? "border-loss/40 bg-loss/10 text-loss" : "border-ice/40 bg-ice/10 text-fg/90"}`}>{children}</p>;
}

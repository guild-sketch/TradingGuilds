import Link from "next/link";
import { isDraft, LEGAL } from "@/lib/legal";

/** Shared frame for the Terms, Privacy and Risk pages: readable width, a contents rail, the date. */
export function LegalPage({ title, intro, children }: { title: string; intro: React.ReactNode; children: React.ReactNode }) {
  return (
    <main className="mx-auto w-full max-w-3xl flex-1 p-6">
      <header className="mb-10">
        <Link href="/today" className="font-display text-base font-bold uppercase tracking-[0.25em]">
          Trading<span className="text-ice"> Guild</span>
        </Link>
        <div className="glow-rule mt-4" />
      </header>
      {isDraft() && (
        <p className="mb-8 border border-loss/40 bg-loss/10 p-3 text-sm text-loss">
          Draft: the operator&apos;s name and contact email are still to be filled in before sign-ups open.
        </p>
      )}
      <h1 className="text-3xl font-bold tracking-wider">{title}</h1>
      <p className="mt-2 text-sm text-subtle">Effective {LEGAL.effective}</p>
      <div className="mt-6 text-muted">{intro}</div>
      <div className="legal mt-10 space-y-10 leading-relaxed text-fg/90">{children}</div>
    </main>
  );
}

export function Section({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <section id={`s${n}`} className="space-y-3">
      <h2 className="font-display text-sm font-semibold uppercase tracking-[0.15em] text-ice-light">{n}. {title}</h2>
      {children}
    </section>
  );
}

export function List({ items }: { items: React.ReactNode[] }) {
  return <ul className="list-disc space-y-1.5 pl-5">{items.map((it, i) => <li key={i}>{it}</li>)}</ul>;
}

/** The contact line: the email once it's set, else a note that it's coming. */
export function Contact() {
  return LEGAL.contact
    ? <a href={`mailto:${LEGAL.contact}`} className="text-ice-light hover:text-fg">{LEGAL.contact}</a>
    : <span className="text-loss">[contact email to be added]</span>;
}

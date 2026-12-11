"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function NavLink({ href, children }: { href: string; children: React.ReactNode }) {
  const path = usePathname();
  const active = path === href || (href !== "/" && path.startsWith(href + "/"));
  return (
    <Link href={href}
      className={`relative py-1 font-display text-[11px] font-medium uppercase tracking-[0.16em] transition-colors hover:text-fg ${active ? "text-fg" : "text-muted"}`}>
      {children}
      {active && <span className="glow-rule absolute -bottom-1 left-0 right-0" />}
    </Link>
  );
}

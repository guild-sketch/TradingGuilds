"use client";

import { useActionState } from "react";
import { signIn } from "./actions";

export default function LoginPage() {
  const [error, action, pending] = useActionState(signIn, null);
  return (
    <main className="flex flex-1 items-center justify-center p-6">
      <form action={action} className="w-full max-w-sm space-y-4 border border-line bg-glass p-8 backdrop-blur-md">
        <h1 className="text-xl font-bold tracking-[0.25em]">Trading<span className="text-ice"> Guild</span></h1>
        <div className="glow-rule" />
        <p className="text-sm text-muted">Private. Sign in to see your log.</p>
        <input name="email" type="email" required placeholder="Email" autoComplete="email"
          className="w-full rounded-sm border border-line-strong bg-ink px-3 py-2 outline-none placeholder:text-subtle focus:border-ice" />
        <input name="password" type="password" required placeholder="Password" autoComplete="current-password"
          className="w-full rounded-sm border border-line-strong bg-ink px-3 py-2 outline-none placeholder:text-subtle focus:border-ice" />
        {error && <p className="text-sm text-loss">{error}</p>}
        <button disabled={pending}
          className="w-full rounded-sm bg-ice px-3 py-2.5 font-display text-xs font-semibold uppercase tracking-widest hover:bg-ice-light disabled:opacity-50">
          {pending ? "Signing in…" : "Sign in"}
        </button>
      </form>
    </main>
  );
}

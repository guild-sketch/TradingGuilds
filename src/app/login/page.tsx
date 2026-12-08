"use client";

import { useActionState } from "react";
import { signIn } from "./actions";

export default function LoginPage() {
  const [error, action, pending] = useActionState(signIn, null);
  return (
    <main className="flex flex-1 items-center justify-center p-6">
      <form action={action} className="w-full max-w-sm space-y-4 rounded-xl border border-zinc-800 bg-zinc-900 p-8">
        <h1 className="text-xl font-semibold">Trading Journal</h1>
        <p className="text-sm text-zinc-400">Private. Sign in to see your log.</p>
        <input name="email" type="email" required placeholder="Email" autoComplete="email"
          className="w-full rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2" />
        <input name="password" type="password" required placeholder="Password" autoComplete="current-password"
          className="w-full rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2" />
        {error && <p className="text-sm text-red-400">{error}</p>}
        <button disabled={pending}
          className="w-full rounded-md bg-emerald-600 px-3 py-2 font-medium hover:bg-emerald-500 disabled:opacity-50">
          {pending ? "Signing in…" : "Sign in"}
        </button>
      </form>
    </main>
  );
}

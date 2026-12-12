"use client";

import Link from "next/link";
import { useActionState } from "react";
import { authButton, authInput, authLink } from "@/components/AuthCard";
import { Turnstile } from "@/components/Turnstile";
import { signIn } from "./actions";

export function LoginForm() {
  const [error, action, pending] = useActionState(signIn, null);
  return (
    <form action={action} className="space-y-4">
      <input name="email" type="email" required placeholder="Email" autoComplete="email" aria-label="Email" className={authInput} />
      <input name="password" type="password" required placeholder="Password" autoComplete="current-password" aria-label="Password" className={authInput} />
      <Turnstile pending={pending} />
      {error && <p className="text-sm text-loss">{error}</p>}
      <button disabled={pending} className={authButton}>{pending ? "Signing in…" : "Sign in"}</button>
      <p className="text-right text-sm"><Link href="/forgot" className={authLink}>Forgot password?</Link></p>
    </form>
  );
}

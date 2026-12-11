"use client";

import Link from "next/link";
import { useActionState } from "react";
import { signUp, type AuthState } from "@/app/auth/actions";
import { authButton, authInput, authLink, Notice } from "@/components/AuthCard";
import { MIN_PASSWORD } from "@/lib/auth-helpers";

export function SignupForm() {
  const [state, action, pending] = useActionState<AuthState, FormData>(signUp, null);
  if (state?.done) return <Notice>{state.done}</Notice>;
  return (
    <form action={action} className="space-y-4">
      <input name="email" type="email" required placeholder="Email" autoComplete="email" aria-label="Email" defaultValue={state?.email ?? ""} className={authInput} />
      <div>
        <input name="password" type="password" required minLength={MIN_PASSWORD} placeholder="Password" autoComplete="new-password" aria-label="Password" className={authInput} />
        <p className="mt-1 text-xs text-subtle">At least {MIN_PASSWORD} characters. Use one you don&apos;t use anywhere else.</p>
      </div>
      <label className="flex items-start gap-2.5 text-sm text-muted">
        <input type="checkbox" name="agree" required className="mt-1" />
        <span>
          I&apos;m 18 or older, and I agree to the <Link href="/terms" target="_blank" className={authLink}>Terms of Use</Link> and <Link href="/privacy" target="_blank" className={authLink}>Privacy Policy</Link>. I&apos;ve read the <Link href="/disclaimer" target="_blank" className={authLink}>Risk Disclosure</Link>.
        </span>
      </label>
      {state?.error && <p className="text-sm text-loss">{state.error}</p>}
      <button disabled={pending} className={authButton}>{pending ? "Creating account…" : "Create account"}</button>
    </form>
  );
}

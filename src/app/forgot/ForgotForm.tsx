"use client";

import { useActionState } from "react";
import { requestReset, type AuthState } from "@/app/auth/actions";
import { authButton, authInput, Notice } from "@/components/AuthCard";
import { Turnstile } from "@/components/Turnstile";

export function ForgotForm() {
  const [state, action, pending] = useActionState<AuthState, FormData>(requestReset, null);
  if (state?.done) return <Notice>{state.done}</Notice>;
  return (
    <form action={action} className="space-y-4">
      <input name="email" type="email" required placeholder="Email" autoComplete="email" aria-label="Email" defaultValue={state?.email ?? ""} className={authInput} />
      <Turnstile pending={pending} />
      {state?.error && <p className="text-sm text-loss">{state.error}</p>}
      <button disabled={pending} className={authButton}>{pending ? "Sending…" : "Send reset link"}</button>
    </form>
  );
}

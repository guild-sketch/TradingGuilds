"use client";

import { useActionState } from "react";
import { setPassword, type AuthState } from "@/app/auth/actions";
import { authButton, authInput, Notice } from "@/components/AuthCard";
import { MIN_PASSWORD } from "@/lib/auth-helpers";

/** New-password form. `then="account"` sends the member to their Account page afterwards. */
export function PasswordForm({ then, label = "Set new password" }: { then?: "account"; label?: string }) {
  const [state, action, pending] = useActionState<AuthState, FormData>(setPassword, null);
  return (
    <form action={action} className="space-y-4">
      {then && <input type="hidden" name="then" value={then} />}
      <input name="password" type="password" required minLength={MIN_PASSWORD} placeholder="New password" autoComplete="new-password" aria-label="New password" className={authInput} />
      <input name="confirm" type="password" required minLength={MIN_PASSWORD} placeholder="New password again" autoComplete="new-password" aria-label="New password again" className={authInput} />
      {state?.error && <p className="text-sm text-loss">{state.error}</p>}
      {state?.done && <Notice>{state.done}</Notice>}
      <button disabled={pending} className={authButton}>{pending ? "Saving…" : label}</button>
    </form>
  );
}

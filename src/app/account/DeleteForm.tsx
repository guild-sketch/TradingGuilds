"use client";

import { useActionState } from "react";
import { deleteMyAccount, type AuthState } from "@/app/auth/actions";

export function DeleteForm() {
  const [state, action, pending] = useActionState<AuthState, FormData>(deleteMyAccount, null);
  return (
    <form action={action} className="space-y-3">
      <label className="block text-sm text-muted">
        Type <b className="text-fg">DELETE</b> to confirm.
        <input name="confirm" autoComplete="off" className="mt-1.5 block w-full max-w-xs border border-line-strong bg-ink px-3 py-2 text-sm text-fg outline-none focus:border-loss" />
      </label>
      {state?.error && <p className="text-sm text-loss">{state.error}</p>}
      <button disabled={pending} className="border border-loss/60 px-4 py-1.5 font-display text-[10px] uppercase tracking-widest text-loss hover:bg-loss hover:text-fg disabled:opacity-50">
        {pending ? "Deleting…" : "Delete my account"}
      </button>
    </form>
  );
}

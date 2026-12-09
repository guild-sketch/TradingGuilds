"use client";

import { useActionState } from "react";
import { saveReview, type ReviewState } from "@/app/review/actions";

/** Wraps one half of the daily review (pre-market or post-session); fields come in as children. */
export function ReviewForm({ day, part, submitLabel, children }: { day: string; part: "pre" | "post"; submitLabel: string; children: React.ReactNode }) {
  const [state, action, pending] = useActionState<ReviewState, FormData>(saveReview, null);
  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="day" value={day} />
      <input type="hidden" name="part" value={part} />
      {children}
      <div className="flex items-center gap-4">
        <button disabled={pending} className="bg-ice px-5 py-2 font-display text-[11px] font-semibold uppercase tracking-widest transition-colors hover:bg-ice-light disabled:opacity-50">
          {pending ? "Saving…" : submitLabel}
        </button>
        {state?.error && <span className="text-sm text-loss">{state.error}</span>}
        {state?.savedAt && !pending && <span className="text-sm text-gain">Saved</span>}
      </div>
    </form>
  );
}

/** A row of radio buttons styled as a segmented control. Works without JavaScript. */
export function Segmented({ name, options, value, label }: { name: string; options: { value: string; label: string }[]; value: string | number | null; label: string }) {
  return (
    <fieldset>
      <legend className="mb-1.5 font-display text-[10px] font-medium uppercase tracking-[0.18em] text-subtle">{label}</legend>
      <div className="flex flex-wrap gap-1.5">
        {options.map((o) => (
          <label key={o.value}
            className="cursor-pointer border border-line-strong px-3 py-1.5 text-sm text-muted transition-colors hover:text-fg has-checked:border-ice has-checked:bg-ice/15 has-checked:text-fg has-focus-visible:outline has-focus-visible:outline-ice">
            <input type="radio" name={name} value={o.value} defaultChecked={String(value ?? "") === o.value} className="sr-only" />
            {o.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

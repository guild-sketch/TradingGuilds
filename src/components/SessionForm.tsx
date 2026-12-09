"use client";

import { useActionState, useState } from "react";
import { createSession, updateSession, type SessionState } from "@/app/backtest/actions";
import { REPLAY_TOOLS, type SessionRow } from "@/lib/backtest";
import { fmtDateTime } from "@/lib/time";
import { Segmented } from "./ReviewForm";

const input = "w-full border border-line-strong bg-ink px-3 py-2 text-sm placeholder:text-subtle outline-none focus:border-ice";
const label = "mb-1.5 block font-display text-[10px] font-medium uppercase tracking-[0.18em] text-subtle";
const button = "bg-ice px-5 py-2 font-display text-[11px] font-semibold uppercase tracking-widest transition-colors hover:bg-ice-light disabled:opacity-50";

/** New-session form, or the edit form for an existing session when `session` is given. */
export function SessionForm({ session, onSaved, onCancel }: { session?: SessionRow; onSaved?: () => void; onCancel?: () => void }) {
  const [state, action, pending] = useActionState<SessionState, FormData>(async (prev, fd) => {
    const res = session ? await updateSession(prev, fd) : await createSession(prev, fd);
    if (res?.ok) onSaved?.();
    return res;
  }, null);
  // React clears a form after its action runs; after a failed save, refill it with what was typed.
  const v = (k: keyof SessionRow, fallback: string | null | undefined) => state?.values?.[k] ?? fallback ?? "";

  return (
    <form action={action} className="space-y-5">
      {session && <input type="hidden" name="id" value={session.id} />}
      {state?.errors && (
        <ul className="border border-loss/40 bg-loss/10 p-3 text-sm text-loss">
          {state.errors.map((e) => <li key={e}>{e}</li>)}
        </ul>
      )}
      <div className="grid gap-4 md:grid-cols-2">
        <label className="md:col-span-2"><span className={label}>Name</span>
          <input name="name" required maxLength={120} defaultValue={v("name", session?.name)} className={input} placeholder="C4 entries, NY AM, MNQ" />
        </label>
        <label className="md:col-span-2"><span className={label}>What are you testing?</span>
          <textarea name="hypothesis" defaultValue={v("hypothesis", session?.hypothesis)} className={`${input} min-h-20`}
            placeholder="One question per session. E.g. Do C4 entries on the 15m, with a 4H bias, pay at least 1R on average in the NY AM session?" />
        </label>
        <Segmented name="instrument" label="Contract" value={v("instrument", session?.instrument)}
          options={[{ value: "", label: "Both" }, { value: "MES", label: "MES" }, { value: "MNQ", label: "MNQ" }]} />
        <label><span className={label}>Replay tool</span>
          <input name="replay_tool" list="replay-tools" maxLength={60} defaultValue={v("replay_tool", session ? session.replay_tool : "NinjaTrader Playback")} className={input} />
          <datalist id="replay-tools">{REPLAY_TOOLS.map((t) => <option key={t} value={t} />)}</datalist>
        </label>
        <label><span className={label}>Market dates from</span>
          <input name="period_start" type="date" defaultValue={v("period_start", session?.period_start)} className={input} />
        </label>
        <label><span className={label}>To</span>
          <input name="period_end" type="date" defaultValue={v("period_end", session?.period_end)} className={input} />
        </label>
        {session && (
          <>
            <Segmented name="status" label="Status" value={v("status", session.status)}
              options={[{ value: "open", label: "Still logging" }, { value: "done", label: "Done" }]} />
            <label className="md:col-span-2"><span className={label}>Conclusion</span>
              <textarea name="conclusion" defaultValue={v("conclusion", session.conclusion)} className={`${input} min-h-20`}
                placeholder="What did the replay show? What will you change in the playbook because of it?" />
            </label>
          </>
        )}
      </div>
      <div className="flex items-center gap-4">
        <button disabled={pending} className={button}>{pending ? "Saving…" : session ? "Save session" : "Start session"}</button>
        {onCancel && <button type="button" onClick={onCancel} className="text-sm text-subtle hover:text-fg">Cancel</button>}
      </div>
    </form>
  );
}

/** The session's title block, with an Edit button that swaps in the form. */
export function SessionHeader({ session, children }: { session: SessionRow; children?: React.ReactNode }) {
  const [editing, setEditing] = useState(false);
  if (editing) {
    return (
      <section className="border border-line bg-glass p-5">
        <SessionForm session={session} onSaved={() => setEditing(false)} onCancel={() => setEditing(false)} />
      </section>
    );
  }
  const period = session.period_start || session.period_end
    ? `${session.period_start ? fmtDate(session.period_start) : "…"} to ${session.period_end ? fmtDate(session.period_end) : "…"}`
    : null;
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-wider">{session.name}</h1>
          <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
            <span className={`border px-2 py-0.5 font-display text-[9px] uppercase tracking-[0.18em] ${session.status === "done" ? "border-line-strong text-subtle" : "border-ice/60 text-ice-light"}`}>
              {session.status === "done" ? "Done" : "Logging"}
            </span>
            <span>{session.instrument ?? "MES + MNQ"}</span>
            {period && <span>{period}</span>}
            {session.replay_tool && <span>{session.replay_tool}</span>}
          </p>
        </div>
        <button onClick={() => setEditing(true)} className="border border-ice/60 px-3 py-1.5 font-display text-[10px] uppercase tracking-widest text-ice-light hover:bg-ice hover:text-fg">Edit session</button>
      </div>
      {session.hypothesis && <p className="max-w-3xl whitespace-pre-wrap border-l-2 border-ice/60 pl-4 text-sm leading-relaxed text-fg/90">{session.hypothesis}</p>}
      {session.conclusion && (
        <div className="max-w-3xl">
          <div className="font-display text-[10px] uppercase tracking-[0.18em] text-subtle">Conclusion</div>
          <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-fg/90">{session.conclusion}</p>
        </div>
      )}
      {children}
    </section>
  );
}

/** "2026-11-03" → "Nov 3, 2026", without a time zone shift. */
const fmtDate = (ymd: string) => fmtDateTime(ymd + "T12:00:00Z", { dateStyle: "medium" });

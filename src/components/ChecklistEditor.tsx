"use client";

import { useState, useTransition } from "react";
import { addChecklistItem, archiveChecklistItem, moveChecklistItem, renameChecklistItem } from "@/app/playbook/actions";

type Item = { id: string; label: string };
const input = "w-full border border-line-strong bg-ink px-2 py-1.5 text-sm placeholder:text-subtle outline-none focus:border-ice";
const icon = "px-1.5 text-subtle hover:text-fg disabled:opacity-30";

export function ChecklistEditor({ items }: { items: Item[] }) {
  const [pending, start] = useTransition();
  const [draft, setDraft] = useState("");
  return (
    <div className={`border border-line bg-glass ${pending ? "opacity-70" : ""}`}>
      <div className="border-b border-line px-4 py-3">
        <div className="font-display text-[10px] uppercase tracking-[0.18em] text-ice">Entry checklist</div>
        <p className="mt-1 text-xs text-subtle">Shown on every new trade. Removing a rule keeps it on trades already logged.</p>
      </div>
      <ol className="divide-y divide-line">
        {items.map((it, i) => (
          <li key={it.id} className="flex items-center gap-2 px-3 py-2">
            <span className="w-5 shrink-0 text-right font-display text-xs text-subtle">{i + 1}</span>
            <input defaultValue={it.label} aria-label={`Rule ${i + 1}`} className={input}
              onBlur={(e) => { const v = e.target.value; if (v.trim() && v !== it.label) start(() => renameChecklistItem(it.id, v)); }} />
            <button type="button" aria-label="Move up" disabled={i === 0} className={icon} onClick={() => start(() => moveChecklistItem(it.id, -1))}>↑</button>
            <button type="button" aria-label="Move down" disabled={i === items.length - 1} className={icon} onClick={() => start(() => moveChecklistItem(it.id, 1))}>↓</button>
            <button type="button" aria-label="Remove" className={`${icon} hover:text-loss`} onClick={() => start(() => archiveChecklistItem(it.id))}>×</button>
          </li>
        ))}
      </ol>
      <form className="flex gap-2 border-t border-line p-3"
        onSubmit={(e) => { e.preventDefault(); const v = draft; setDraft(""); start(() => addChecklistItem(v)); }}>
        <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Add a rule…" className={input} />
        <button disabled={!draft.trim()} className="shrink-0 bg-ice px-3 font-display text-[10px] font-semibold uppercase tracking-widest hover:bg-ice-light disabled:opacity-40">Add</button>
      </form>
    </div>
  );
}

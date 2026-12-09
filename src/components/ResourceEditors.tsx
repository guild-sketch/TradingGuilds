"use client";

import { useActionState, useEffect, useState } from "react";
import { deleteResource, deleteTerm, saveResource, saveTerm, type FormState } from "@/app/resources/actions";

const input = "w-full border border-line-strong bg-ink px-3 py-2 text-sm placeholder:text-subtle outline-none focus:border-ice";
const btn = "bg-ice px-4 py-2 font-display text-[10px] font-semibold uppercase tracking-widest hover:bg-ice-light disabled:opacity-50";
const ghost = "font-display text-[10px] uppercase tracking-widest text-subtle hover:text-fg";

export type ResourceRow = { id: string; url: string; title: string | null; author: string | null; topic: string; note: string | null; position: number };
export type TermRow = { id: string; term: string; definition: string; position: number };

function useCloseOnSave(state: FormState, close: () => void) {
  useEffect(() => { if (state?.ok) close(); }, [state, close]);
}

export function ResourceForm({ resource, topics, onDone }: { resource?: ResourceRow; topics: string[]; onDone?: () => void }) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveResource, null);
  const [key, setKey] = useState(0);
  useCloseOnSave(state, () => { onDone?.(); if (!resource) setKey((k) => k + 1); });
  return (
    <form key={key} action={action} className="grid gap-3 border border-line bg-glass p-4 md:grid-cols-2">
      {resource && <input type="hidden" name="id" value={resource.id} />}
      <input name="url" required defaultValue={resource?.url} placeholder="YouTube video, channel (@handle) or any https:// link" className={`${input} md:col-span-2`} />
      <input name="topic" list="topics" defaultValue={resource?.topic} placeholder="Topic, e.g. Fractal model" className={input} />
      <datalist id="topics">{topics.map((t) => <option key={t} value={t} />)}</datalist>
      <input name="title" defaultValue={resource?.title ?? ""} placeholder="Title (optional for YouTube)" className={input} />
      <textarea name="note" defaultValue={resource?.note ?? ""} placeholder="Why it's worth watching (optional)" className={`${input} min-h-20 md:col-span-2`} />
      <input name="author" defaultValue={resource?.author ?? ""} placeholder="Creator (optional)" className={input} />
      <input name="position" type="number" defaultValue={resource?.position ?? 0} placeholder="Order" className={input} />
      <div className="flex items-center gap-4 md:col-span-2">
        <button disabled={pending} className={btn}>{pending ? "Saving…" : resource ? "Save" : "Add resource"}</button>
        {onDone && <button type="button" onClick={onDone} className={ghost}>Cancel</button>}
        {state?.error && <span className="text-sm text-loss">{state.error}</span>}
      </div>
    </form>
  );
}

export function ResourceAdmin({ resource, topics }: { resource: ResourceRow; topics: string[] }) {
  const [editing, setEditing] = useState(false);
  if (editing) return <div className="mt-3"><ResourceForm resource={resource} topics={topics} onDone={() => setEditing(false)} /></div>;
  return (
    <div className="mt-3 flex gap-4">
      <button onClick={() => setEditing(true)} className={ghost}>Edit</button>
      <form action={deleteResource}><input type="hidden" name="id" value={resource.id} /><button className={`${ghost} hover:text-loss`}>Delete</button></form>
    </div>
  );
}

export function TermForm({ term, onDone }: { term?: TermRow; onDone?: () => void }) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveTerm, null);
  const [key, setKey] = useState(0);
  useCloseOnSave(state, () => { onDone?.(); if (!term) setKey((k) => k + 1); });
  return (
    <form key={key} action={action} className="grid gap-3 border border-line bg-glass p-4 md:grid-cols-[1fr_3fr_80px_auto]">
      {term && <input type="hidden" name="id" value={term.id} />}
      <input name="term" required defaultValue={term?.term} placeholder="Term" className={input} />
      <input name="definition" required defaultValue={term?.definition} placeholder="Definition, in your own words" className={input} />
      <input name="position" type="number" defaultValue={term?.position ?? 0} placeholder="Order" className={input} />
      <div className="flex items-center gap-3">
        <button disabled={pending} className={btn}>{pending ? "…" : term ? "Save" : "Add"}</button>
        {onDone && <button type="button" onClick={onDone} className={ghost}>Cancel</button>}
      </div>
      {state?.error && <span className="text-sm text-loss md:col-span-4">{state.error}</span>}
    </form>
  );
}

export function TermAdmin({ term }: { term: TermRow }) {
  const [editing, setEditing] = useState(false);
  if (editing) return <div className="mt-2"><TermForm term={term} onDone={() => setEditing(false)} /></div>;
  return (
    <span className="ml-3 inline-flex gap-3 align-middle">
      <button onClick={() => setEditing(true)} className={ghost}>Edit</button>
      <form action={deleteTerm} className="inline"><input type="hidden" name="id" value={term.id} /><button className={`${ghost} hover:text-loss`}>Delete</button></form>
    </span>
  );
}

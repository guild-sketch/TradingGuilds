"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { uploadProblem } from "@/lib/storage-limits";

type Shot = { id: string; storage_path: string; url: string | null; caption?: string | null };
const MAX_BYTES = 10 * 1024 * 1024;

/** Image gallery backed by private storage. Rows go into `table` with `extra` columns
 *  (e.g. a trade_id); files live under <user id>/<folder>/. */
export function Screenshots({
  shots,
  folder,
  table = "trade_screenshots",
  extra = {},
  title = "Screenshots",
  captions = false,
}: {
  shots: Shot[];
  folder: string;
  table?: "trade_screenshots" | "playbook_examples";
  extra?: Record<string, string>;
  title?: string;
  /** Show an editable caption under each image (saved to the row's `caption`). */
  captions?: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  async function upload(files: File[]) {
    const images = files.filter((f) => f.type.startsWith("image/"));
    if (!images.length) return;
    setBusy(true);
    setError(null);
    const supabase = createClient();
    const { data } = await supabase.auth.getUser();
    const uid = data.user?.id;
    if (!uid) { setError("You're signed out."); setBusy(false); return; }
    for (const f of images) {
      if (f.size > MAX_BYTES) { setError(`${f.name} is over 10 MB.`); continue; }
      const ext = (f.type.split("/")[1] || "png").replace("jpeg", "jpg");
      const path = `${uid}/${folder}/${crypto.randomUUID()}.${ext}`;
      const up = await supabase.storage.from("screenshots").upload(path, f, { contentType: f.type });
      if (up.error) { setError(uploadProblem(up.error.message)); continue; }
      const row = await supabase.from(table).insert({ ...extra, storage_path: path });
      if (row.error) setError("Saved the image but not its record: " + row.error.message);
    }
    setBusy(false);
    router.refresh();
  }

  async function remove(s: Shot) {
    const supabase = createClient();
    await supabase.storage.from("screenshots").remove([s.storage_path]);
    await supabase.from(table).delete().eq("id", s.id);
    router.refresh();
  }

  async function saveCaption(s: Shot, value: string) {
    const caption = value.trim() || null;
    if (caption === (s.caption ?? null)) return;
    const supabase = createClient();
    const res = await supabase.from(table).update({ caption }).eq("id", s.id);
    if (res.error) setError("Couldn't save the caption: " + res.error.message);
    else router.refresh();
  }

  // Paste a chart screenshot straight from the clipboard (e.g. TradingView's copy-image).
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ["INPUT", "TEXTAREA"].includes(target.tagName)) return;
      const files = Array.from(e.clipboardData?.files ?? []);
      if (files.length) { e.preventDefault(); upload(files); }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  });

  return (
    <section className="space-y-3">
      <h2 className="flex items-center gap-3 text-sm font-semibold tracking-[0.15em] before:h-3 before:w-0.5 before:bg-ice">{title}</h2>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        {shots.map((s) => (
          <div key={s.id} className="group relative overflow-hidden rounded-sm border border-line">
            {s.url && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={s.url} alt={s.caption || title} className="aspect-video w-full cursor-zoom-in object-cover" onClick={() => setOpen(s.url)} />
            )}
            {captions ? (
              <div className="border-t border-line p-1.5">
                <input
                  defaultValue={s.caption ?? ""}
                  placeholder="Caption: what made this A+?"
                  aria-label="Caption"
                  maxLength={200}
                  onBlur={(e) => saveCaption(s, e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
                  className="w-full border border-line bg-ink/60 px-2 py-1 text-xs text-muted focus:border-ice focus:text-fg focus:outline-none"
                />
              </div>
            ) : (
              s.caption && <div className="border-t border-line px-2 py-1 text-xs text-muted">{s.caption}</div>
            )}
            <button onClick={() => remove(s)} className="absolute right-1 top-1 hidden rounded bg-black/70 px-2 text-xs text-red-300 group-hover:block">Delete</button>
          </div>
        ))}
        <label className="flex aspect-video cursor-pointer flex-col items-center justify-center rounded-sm border border-dashed border-line-strong text-sm text-subtle hover:border-ice"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => { e.preventDefault(); upload(Array.from(e.dataTransfer.files)); }}>
          <input type="file" accept="image/*" multiple className="hidden" onChange={(e) => upload(Array.from(e.target.files ?? []))} />
          {busy ? "Uploading…" : <>Drop, click, or paste (Ctrl+V)<span className="text-xs">PNG or JPG, up to 10 MB</span></>}
        </label>
      </div>
      {error && <p className="text-sm text-loss">{error}</p>}
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-6" onClick={() => setOpen(null)}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={open} alt="Trade screenshot, full size" className="max-h-full max-w-full" />
        </div>
      )}
    </section>
  );
}

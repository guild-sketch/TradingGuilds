"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { instrumentFromName, parseNinjaBars, serializeBars, type ParseResult } from "@/lib/bars";
import { createClient } from "@/lib/supabase/client";
import { fmtDateTime } from "@/lib/time";
import { uploadProblem } from "@/lib/storage-limits";

const MAX_BYTES = 150 * 1024 * 1024;
const input = "w-full border border-line-strong bg-ink px-3 py-2 text-sm placeholder:text-subtle outline-none focus:border-ice";
const label = "mb-1.5 block font-display text-[10px] font-medium uppercase tracking-[0.18em] text-subtle";
const fmt = (t: number) => fmtDateTime(new Date(t * 1000).toISOString(), { dateStyle: "medium", timeStyle: "short" });

/** Gzip text in the browser before upload: a month of minute bars drops to a few hundred KB. */
async function gzip(text: string): Promise<Blob> {
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream("gzip"));
  return new Response(stream).blob();
}

/** Reads a NinjaTrader minute-bar export in the browser, shows what's in it, then stores it privately. */
export function BarUpload() {
  const router = useRouter();
  const [file, setFile] = useState<{ name: string; text: string } | null>(null);
  const [stamps, setStamps] = useState<"end" | "start">("end");
  const [instrument, setInstrument] = useState<"MES" | "MNQ" | "">("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  // Parsing a few hundred thousand lines takes a moment, so only redo it when the file or stamps change.
  const parsed: ParseResult | null = useMemo(() => (file ? parseNinjaBars(file.text, stamps) : null), [file, stamps]);
  const notMinute = parsed && parsed.bars.length > 1 && parsed.spacing !== 1;

  async function pick(f: File | undefined) {
    setError(null);
    setDone(null);
    if (!f) return;
    if (f.size > MAX_BYTES) { setError("That file is over 150 MB. Export a shorter date range."); return; }
    const text = await f.text();
    setFile({ name: f.name, text });
    setInstrument(instrumentFromName(f.name) ?? "");
    setName(f.name.replace(/\.(Last|Bid|Ask)?\.?txt$/i, "").replace(/\.txt$/i, "").slice(0, 120));
  }

  async function upload() {
    if (!parsed || !parsed.bars.length || !instrument) return;
    setBusy(true);
    setError(null);
    const supabase = createClient();
    const { data } = await supabase.auth.getUser();
    const uid = data.user?.id;
    if (!uid) { setError("You're signed out."); setBusy(false); return; }
    const path = `${uid}/${crypto.randomUUID()}.tgbars.gz`;
    const blob = await gzip(serializeBars(parsed.bars));
    const up = await supabase.storage.from("market-data").upload(path, blob, { contentType: "application/gzip" });
    if (up.error) { setError(uploadProblem(up.error.message)); setBusy(false); return; }
    const bars = parsed.bars;
    const row = await supabase.from("bar_sets").insert({
      instrument,
      label: name.trim() || file!.name,
      first_bar: new Date(bars[0].t * 1000).toISOString(),
      last_bar: new Date(bars[bars.length - 1].t * 1000).toISOString(),
      bar_count: bars.length,
      storage_path: path,
    });
    if (row.error) {
      await supabase.storage.from("market-data").remove([path]);
      setError("Could not save it: " + row.error.message);
      setBusy(false);
      return;
    }
    setDone(`Saved ${bars.length.toLocaleString()} bars (${(blob.size / 1024).toFixed(0)} KB stored).`);
    setFile(null);
    setBusy(false);
    router.refresh();
  }

  return (
    <div className="space-y-5">
      <label className="block cursor-pointer border border-dashed border-line-strong bg-ink/60 px-5 py-6 text-center text-sm text-muted transition-colors hover:border-ice hover:text-fg">
        <input type="file" accept=".txt,.csv,text/plain" className="sr-only" onChange={(e) => pick(e.target.files?.[0])} />
        {file ? <>Reading <span className="text-fg">{file.name}</span>. Choose another file to replace it.</> : "Choose a NinjaTrader minute-bar export (.txt)"}
      </label>

      {parsed && (
        <div className="space-y-4 border border-line bg-glass p-5">
          {parsed.bars.length === 0 ? (
            <p className="text-sm text-loss">
              No bars found. Each line should look like <code className="text-fg">20261202 143100;21000.25;21002.00;20999.50;21001.75;120</code>.
              {parsed.firstBadLine && <> The first line read was <code className="text-fg">{parsed.firstBadLine}</code>.</>}
            </p>
          ) : (
            <>
              <dl className="grid grid-cols-2 gap-3 text-sm md:grid-cols-4">
                <div><dt className={label}>Bars</dt><dd className="tabular-nums">{parsed.bars.length.toLocaleString()}</dd></div>
                <div><dt className={label}>From</dt><dd>{fmt(parsed.bars[0].t)}</dd></div>
                <div><dt className={label}>To</dt><dd>{fmt(parsed.bars[parsed.bars.length - 1].t)}</dd></div>
                <div><dt className={label}>Skipped lines</dt><dd className={parsed.skipped ? "text-loss" : ""}>{parsed.skipped}</dd></div>
              </dl>
              {notMinute && (
                <p className="text-sm text-loss">
                  These look like {parsed.spacing}-minute bars. Export 1-minute bars instead; the replay builds every higher timeframe from them.
                </p>
              )}
              <div className="grid gap-4 md:grid-cols-3">
                <label><span className={label}>Contract</span>
                  <select className={input} value={instrument} onChange={(e) => setInstrument(e.target.value as "MES" | "MNQ" | "")}>
                    <option value="">Choose…</option><option>MES</option><option>MNQ</option>
                  </select>
                </label>
                <label><span className={label}>Name</span>
                  <input className={input} value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />
                </label>
                <label><span className={label}>Time stamps in the file</span>
                  <select className={input} value={stamps} onChange={(e) => setStamps(e.target.value as "end" | "start")}>
                    <option value="end">End of bar (NinjaTrader)</option>
                    <option value="start">Start of bar</option>
                  </select>
                </label>
              </div>
              <button onClick={upload} disabled={busy || !instrument || !!notMinute}
                className="bg-ice px-5 py-2 font-display text-[11px] font-semibold uppercase tracking-widest transition-colors hover:bg-ice-light disabled:opacity-50">
                {busy ? "Saving…" : "Save market data"}
              </button>
            </>
          )}
        </div>
      )}
      {error && <p className="text-sm text-loss">{error}</p>}
      {done && <p className="text-sm text-gain">{done}</p>}
    </div>
  );
}

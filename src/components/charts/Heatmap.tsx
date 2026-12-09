"use client";

import { useState } from "react";
import type { Heat } from "@/lib/stats";
import { money } from "@/lib/trades";

type Metric = "net" | "avgR" | "trades";
const METRICS: { key: Metric; label: string }[] = [
  { key: "net", label: "Net P&L" },
  { key: "avgR", label: "Avg R" },
  { key: "trades", label: "Trades" },
];

const fmt = (m: Metric, v: number | null) =>
  v == null ? "—" : m === "net" ? money(v) : m === "avgR" ? `${v.toFixed(2)}R` : String(v);

/**
 * Colour for a cell. P&L and R diverge from a neutral grey: ice blue above zero, red below,
 * deeper with size. Trade counts use one hue, brighter with more trades.
 */
function fill(m: Metric, v: number | null, max: number) {
  if (v == null) return "var(--color-viz-mid)";
  if (m === "trades") return `color-mix(in oklab, var(--color-viz-seq-hi) ${Math.round(12 + 88 * (v / (max || 1)))}%, var(--color-viz-seq-lo))`;
  if (v === 0 || max === 0) return "var(--color-viz-mid)";
  const pct = Math.round(22 + 78 * Math.min(1, Math.abs(v) / max));
  return `color-mix(in oklab, ${v > 0 ? "var(--color-viz-pos)" : "var(--color-viz-neg)"} ${pct}%, var(--color-viz-mid))`;
}

export function Heatmap({ title, subtitle, rowLabel, heat }: { title: string; subtitle: string; rowLabel: string; heat: Heat }) {
  const [metric, setMetric] = useState<Metric>("net");
  const [active, setActive] = useState<string | null>(null);
  const [table, setTable] = useState(false);

  const value = (k: string) => {
    const c = heat.cells[k];
    if (!c) return null;
    return metric === "net" ? c.net : metric === "avgR" ? c.avgR : c.trades;
  };
  const keys = Object.keys(heat.cells);
  const max = Math.max(0, ...keys.map((k) => Math.abs(value(k) ?? 0)));
  const a = active ? heat.cells[active] : null;
  const [ar, ac] = active ? active.split("|") : ["", ""];
  const wide = heat.cols.length > 10; // long time axes stretch to the card instead of scrolling

  if (!keys.length) {
    return (
      <figure className="border border-line bg-glass p-5">
        <div className="font-display text-[10px] uppercase tracking-[0.18em] text-ice">{title}</div>
        <p className="mt-3 text-sm text-subtle">No closed trades in this view yet.</p>
      </figure>
    );
  }

  return (
    <figure className="border border-line bg-glass p-5">
      <figcaption className="mb-4 flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="font-display text-[10px] uppercase tracking-[0.18em] text-ice">{title}</div>
          <p className="mt-1 text-xs text-subtle">{subtitle}</p>
        </div>
        <div className="flex items-center gap-4">
          <div className="flex gap-1" role="group" aria-label="Colour cells by">
            {METRICS.map((m) => (
              <button key={m.key} type="button" onClick={() => setMetric(m.key)} aria-pressed={metric === m.key}
                className={`border px-2 py-1 text-xs transition-colors ${metric === m.key ? "border-ice bg-ice/15 text-fg" : "border-line-strong text-muted hover:text-fg"}`}>
                {m.label}
              </button>
            ))}
          </div>
          <button type="button" onClick={() => setTable(!table)} className="font-display text-[10px] uppercase tracking-widest text-subtle hover:text-fg">
            {table ? "Show grid" : "Show table"}
          </button>
        </div>
      </figcaption>

      {table ? (
        <div className="max-h-80 overflow-auto">
          <table className="w-full text-sm tabular-nums">
            <thead className="sticky top-0 bg-ink text-left font-display text-[10px] uppercase tracking-[0.15em] text-subtle">
              <tr>
                <th className="py-1.5 pr-3">{rowLabel}</th><th className="py-1.5 pr-3">Column</th>
                <th className="py-1.5 pr-3 text-right">Trades</th><th className="py-1.5 pr-3 text-right">Win rate</th>
                <th className="py-1.5 pr-3 text-right">Avg R</th><th className="py-1.5 text-right">Net</th>
              </tr>
            </thead>
            <tbody>
              {heat.rows.flatMap((r) => heat.cols.map((c) => [r, c, heat.cells[`${r}|${c}`]] as const)).filter(([, , cell]) => cell).map(([r, c, cell]) => (
                <tr key={`${r}|${c}`} className="border-t border-line">
                  <td className="py-1.5 pr-3">{r}</td><td className="py-1.5 pr-3">{c}</td>
                  <td className="py-1.5 pr-3 text-right">{cell!.trades}</td>
                  <td className="py-1.5 pr-3 text-right">{cell!.winRate == null ? "—" : `${Math.round(cell!.winRate * 100)}%`}</td>
                  <td className="py-1.5 pr-3 text-right">{cell!.avgR ?? "—"}</td>
                  <td className="py-1.5 text-right">{money(cell!.net)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <>
          <div className="relative overflow-x-auto pb-1" onPointerLeave={() => setActive(null)}>
            <div className={`grid gap-[2px] ${wide ? "w-full min-w-max" : "w-max"}`}
              style={{ gridTemplateColumns: `minmax(4.5rem, auto) repeat(${heat.cols.length}, minmax(2.5rem, ${wide ? "1fr" : "4.5rem"}))` }}>
              <div />
              {heat.cols.map((c) => (
                <div key={c} className="truncate px-1 pb-1 text-center text-[11px] text-subtle" title={c}>{c}</div>
              ))}
              {heat.rows.map((r) => (
                <Row key={r} r={r} cols={heat.cols} cells={heat.cells} metric={metric} max={max} value={value} active={active} setActive={setActive} />
              ))}
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-xs text-subtle">
            <Legend metric={metric} max={max} />
            <div aria-live="polite" className="min-h-10 text-right">
              {a ? (
                <>
                  <div className="text-sm font-semibold tabular-nums text-fg">{fmt(metric, value(active!))}</div>
                  <div>{ar} · {ac} · {a.trades} trade{a.trades === 1 ? "" : "s"} · {a.winRate == null ? "—" : `${Math.round(a.winRate * 100)}% wins`} · {a.avgR == null ? "no R" : `${a.avgR}R avg`} · {money(a.net)}</div>
                </>
              ) : (
                <span>Hover or tap a cell for its numbers.</span>
              )}
            </div>
          </div>
        </>
      )}
    </figure>
  );
}

function Row({ r, cols, cells, metric, max, value, active, setActive }: {
  r: string; cols: string[]; cells: Heat["cells"]; metric: Metric; max: number;
  value: (k: string) => number | null; active: string | null; setActive: (k: string | null) => void;
}) {
  return (
    <>
      <div className="flex items-center pr-2 text-xs text-muted">{r}</div>
      {cols.map((c) => {
        const k = `${r}|${c}`;
        const cell = cells[k];
        if (!cell) return <div key={k} className="h-9 rounded-[2px] border border-line" aria-hidden />;
        const v = value(k);
        return (
          <button key={k} type="button"
            aria-label={`${r}, ${c}: ${fmt(metric, v)}, ${cell.trades} trades`}
            onPointerEnter={() => setActive(k)} onFocus={() => setActive(k)} onClick={() => setActive(k)}
            className={`h-9 rounded-[2px] outline-none transition-[filter] hover:brightness-125 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-fg ${active === k ? "outline outline-1 outline-fg" : ""}`}
            style={{ background: fill(metric, v, max) }} />
        );
      })}
    </>
  );
}

function Legend({ metric, max }: { metric: Metric; max: number }) {
  if (metric === "trades") {
    return (
      <div className="flex items-center gap-2">
        <span>1</span>
        <span className="h-2 w-28 rounded-[2px]" style={{ background: "linear-gradient(90deg, color-mix(in oklab, var(--color-viz-seq-hi) 12%, var(--color-viz-seq-lo)), var(--color-viz-seq-hi))" }} />
        <span>{max} trades</span>
      </div>
    );
  }
  return (
    <div className="flex items-center gap-2 tabular-nums">
      <span>{fmt(metric, -max)}</span>
      <span className="h-2 w-36 rounded-[2px]" style={{ background: "linear-gradient(90deg, var(--color-viz-neg), var(--color-viz-mid), var(--color-viz-pos))" }} />
      <span>{fmt(metric, max)}</span>
      <span className="ml-2 flex items-center gap-1.5"><span className="inline-block h-3 w-3 rounded-[2px] border border-line" /> no trades</span>
    </div>
  );
}

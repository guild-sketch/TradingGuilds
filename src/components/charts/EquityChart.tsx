"use client";

import { useEffect, useRef, useState } from "react";
import { fmtR } from "@/lib/backtest";
import { money } from "@/lib/trades";

export type EquityDatum = { n: number; label: string; pnl: number; cum: number };

const H = 240;
const M = { top: 14, right: 84, bottom: 30, left: 64 };
const SURFACE = "#05080c";

function niceStep(span: number) {
  const raw = span / 4 || 1;
  const pow = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 2.5, 5, 10].map((m) => m * pow).find((s) => s >= raw)!;
}
const compactUsd = (v: number) =>
  Math.abs(v) >= 10000 ? `${v < 0 ? "-" : ""}$${Math.round(Math.abs(v) / 1000)}K` : money(v).replace(".00", "");
const compactR = (v: number) => `${v < 0 ? "−" : ""}${Math.abs(Math.round(v * 10) / 10)}R`;

/**
 * Running total across closed trades, in dollars or in R. Hover, tap or use the arrow keys
 * to read any point.
 */
export function EquityChart({
  points,
  unit = "usd",
  title = "Equity curve",
  subtitle = "Running net P&L, one step per closed trade.",
}: {
  points: EquityDatum[];
  unit?: "usd" | "r";
  title?: string;
  subtitle?: string;
}) {
  const fmt = unit === "r" ? (v: number) => fmtR(v) : money;
  const compact = unit === "r" ? compactR : compactUsd;
  const wrap = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(900);
  const [active, setActive] = useState<number | null>(null);
  const [table, setTable] = useState(false);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(320, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, [table]);

  const data = [{ n: 0, label: "Start", pnl: 0, cum: 0 }, ...points];
  const N = Math.max(1, points.length);
  const lo = Math.min(0, ...data.map((d) => d.cum));
  const hi = Math.max(0, ...data.map((d) => d.cum));
  const step = niceStep(hi - lo);
  const yMin = Math.floor(lo / step) * step;
  const yMax = Math.max(Math.ceil(hi / step) * step, yMin + step);
  const pw = width - M.left - M.right;
  const ph = H - M.top - M.bottom;
  const x = (n: number) => M.left + (n / N) * pw;
  const y = (v: number) => M.top + ((yMax - v) / (yMax - yMin)) * ph;
  const ticks: number[] = [];
  for (let v = yMin; v <= yMax + 1e-9; v += step) ticks.push(Math.round(v * 100) / 100);

  const line = data.map((d, i) => `${i ? "L" : "M"}${x(d.n).toFixed(1)},${y(d.cum).toFixed(1)}`).join("");
  const area = `${line}L${x(N).toFixed(1)},${y(0).toFixed(1)}L${x(0).toFixed(1)},${y(0).toFixed(1)}Z`;
  const last = data[data.length - 1];
  const a = active != null ? data[active] : null;
  const xTicks = [...new Set([1, Math.ceil(N / 2), N])].filter((n) => n >= 1 && n <= points.length);

  function pick(clientX: number) {
    const rect = wrap.current!.getBoundingClientRect();
    const n = Math.round(((clientX - rect.left - M.left) / pw) * N);
    setActive(Math.min(N, Math.max(1, n)));
  }

  return (
    <figure className="border border-line bg-glass p-5">
      <figcaption className="mb-4 flex items-baseline justify-between gap-4">
        <div>
          <div className="font-display text-[10px] uppercase tracking-[0.18em] text-ice">{title}</div>
          <p className="mt-1 text-xs text-subtle">{subtitle}</p>
        </div>
        <button type="button" onClick={() => setTable(!table)} className="font-display text-[10px] uppercase tracking-widest text-subtle hover:text-fg">
          {table ? "Show chart" : "Show table"}
        </button>
      </figcaption>

      {table ? (
        <div className="max-h-72 overflow-y-auto">
          <table className="w-full text-sm tabular-nums">
            <thead className="sticky top-0 bg-ink text-left font-display text-[10px] uppercase tracking-[0.15em] text-subtle">
              <tr>
                <th className="py-1.5 pr-3">#</th>
                <th className="py-1.5 pr-3">Closed</th>
                <th className="py-1.5 pr-3 text-right">Trade</th>
                <th className="py-1.5 text-right">Running</th>
              </tr>
            </thead>
            <tbody>
              {points.map((p) => (
                <tr key={p.n} className="border-t border-line">
                  <td className="py-1.5 pr-3 text-subtle">{p.n}</td>
                  <td className="py-1.5 pr-3">{p.label}</td>
                  <td className="py-1.5 pr-3 text-right">{fmt(p.pnl)}</td>
                  <td className="py-1.5 text-right">{fmt(p.cum)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div
          ref={wrap}
          tabIndex={0}
          role="img"
          aria-label={`${title} over ${points.length} closed trades, ending at ${fmt(last.cum)}. Use the arrow keys to step through trades, or show the table.`}
          className="relative touch-pan-y outline-none focus-visible:outline focus-visible:outline-1 focus-visible:outline-ice"
          onPointerMove={(e) => pick(e.clientX)}
          onPointerDown={(e) => pick(e.clientX)}
          onPointerLeave={() => setActive(null)}
          onBlur={() => setActive(null)}
          onKeyDown={(e) => {
            if (e.key === "ArrowRight") { e.preventDefault(); setActive(Math.min(N, (active ?? 0) + 1)); }
            if (e.key === "ArrowLeft") { e.preventDefault(); setActive(Math.max(1, (active ?? N + 1) - 1)); }
            if (e.key === "Escape") setActive(null);
          }}
        >
          <svg width={width} height={H} className="block overflow-visible">
            {ticks.map((v) => (
              <g key={v}>
                <line x1={M.left} x2={M.left + pw} y1={y(v)} y2={y(v)} strokeWidth={1} shapeRendering="crispEdges"
                  stroke={v === 0 ? "var(--color-viz-axis)" : "var(--color-viz-grid)"} />
                <text x={M.left - 10} y={y(v)} dy="0.32em" textAnchor="end" className="fill-subtle text-[11px] tabular-nums">{compact(v)}</text>
              </g>
            ))}
            {xTicks.map((n) => (
              <text key={n} x={x(n)} y={H - 8} textAnchor={n === N ? "end" : n === 1 ? "start" : "middle"} className="fill-subtle text-[11px]">
                {points[n - 1].label}
              </text>
            ))}
            <path d={area} fill="var(--color-viz-pos)" fillOpacity={0.1} />
            <path d={line} fill="none" stroke="var(--color-viz-pos)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            <circle cx={x(last.n)} cy={y(last.cum)} r={4} fill="var(--color-viz-pos)" stroke={SURFACE} strokeWidth={2} />
            <text x={x(last.n) + 10} y={y(last.cum)} dy="0.32em" className="fill-fg text-xs font-semibold tabular-nums">{fmt(last.cum)}</text>
            {a && (
              <g>
                <line x1={x(a.n)} x2={x(a.n)} y1={M.top} y2={M.top + ph} stroke="var(--color-viz-axis)" strokeWidth={1} shapeRendering="crispEdges" />
                <circle cx={x(a.n)} cy={y(a.cum)} r={4.5} fill="var(--color-viz-pos)" stroke={SURFACE} strokeWidth={2} />
              </g>
            )}
          </svg>
          {a && (
            <div
              className="pointer-events-none absolute z-10 min-w-40 border border-line-strong bg-ink/95 px-3 py-2 text-xs shadow-lg"
              style={{ left: Math.min(x(a.n) + 12, width - 180), top: Math.max(0, y(a.cum) - 72) }}
            >
              <div className="text-sm font-semibold tabular-nums text-fg">{fmt(a.cum)}</div>
              <div className="mt-0.5 text-muted">Trade {a.n} · {a.label}</div>
              <div className="mt-1 flex items-center gap-2 text-muted">
                <span className="inline-block h-0.5 w-3" style={{ background: a.pnl >= 0 ? "var(--color-viz-pos)" : "var(--color-viz-neg)" }} />
                This trade <span className="tabular-nums text-fg">{fmt(a.pnl)}</span>
              </div>
            </div>
          )}
        </div>
      )}
    </figure>
  );
}

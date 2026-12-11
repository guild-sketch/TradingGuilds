"use client";

import { useEffect, useRef, useState } from "react";
import { usd } from "@/lib/prop";

export type AccountDatum = { n: number; label: string; balance: number; level: number | null };

const H = 260;
const M = { top: 14, right: 92, bottom: 30, left: 72 };
const SURFACE = "#05080c";

function niceStep(span: number) {
  const raw = span / 4 || 1;
  const pow = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 2.5, 5, 10].map((m) => m * pow).find((s) => s >= raw)!;
}
const compact = (v: number) => (Math.abs(v) >= 10000 ? `$${(v / 1000).toLocaleString("en-US", { maximumFractionDigits: 1 })}K` : usd(v).replace(".00", ""));

/**
 * Account balance after each exit, with the max-loss level it must stay above and the profit
 * target. Hover, tap or use the arrow keys to read any point.
 */
export function AccountChart({ points, start, target }: { points: AccountDatum[]; start: number; target: number | null }) {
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

  const N = Math.max(1, points.length - 1);
  const values = points.flatMap((p) => (p.level == null ? [p.balance] : [p.balance, p.level]));
  if (target != null) values.push(target);
  const lo = Math.min(start, ...values);
  const hi = Math.max(start, ...values);
  const step = niceStep(hi - lo);
  const yMin = Math.floor(lo / step) * step;
  const yMax = Math.max(Math.ceil(hi / step) * step, yMin + step);
  const pw = width - M.left - M.right;
  const ph = H - M.top - M.bottom;
  const x = (n: number) => M.left + (n / N) * pw;
  const y = (v: number) => M.top + ((yMax - v) / (yMax - yMin)) * ph;
  const ticks: number[] = [];
  for (let v = yMin; v <= yMax + 1e-9; v += step) ticks.push(Math.round(v * 100) / 100);

  const balanceLine = points.map((p, i) => `${i ? "L" : "M"}${x(p.n).toFixed(1)},${y(p.balance).toFixed(1)}`).join("");
  // The level changes after an exit, so draw it as steps.
  const levelLine = points.some((p) => p.level != null)
    ? points.map((p, i) => {
        const yy = y(p.level ?? 0).toFixed(1);
        return i ? `H${x(p.n).toFixed(1)}V${yy}` : `M${x(0).toFixed(1)},${yy}`;
      }).join("") + `H${x(N).toFixed(1)}`
    : null;
  const last = points[points.length - 1];
  const a = active != null ? points[active] : null;
  const xTicks = points.length > 1 ? [...new Set([1, Math.ceil(N / 2), N])].filter((n) => n >= 1 && n < points.length) : [];

  function pick(clientX: number) {
    const rect = wrap.current!.getBoundingClientRect();
    const n = Math.round(((clientX - rect.left - M.left) / pw) * N);
    setActive(Math.min(points.length - 1, Math.max(0, n)));
  }

  const legend = [
    { key: "Balance", swatch: <span className="inline-block h-0.5 w-4" style={{ background: "var(--color-viz-pos)" }} /> },
    ...(levelLine ? [{ key: "Max-loss level", swatch: <span className="inline-block w-4 border-t-2 border-dashed" style={{ borderColor: "var(--color-viz-neg)" }} /> }] : []),
    ...(target != null ? [{ key: "Profit target", swatch: <span className="inline-block w-4 border-t-2 border-dotted" style={{ borderColor: "var(--color-muted)" }} /> }] : []),
  ];

  return (
    <figure className="border border-line bg-glass p-5">
      <figcaption className="mb-4 flex flex-wrap items-baseline justify-between gap-4">
        <div>
          <div className="font-display text-[10px] uppercase tracking-[0.18em] text-ice">Balance and max-loss level</div>
          <p className="mt-1 text-xs text-subtle">One step per exit. The account fails if the balance touches the red line.</p>
        </div>
        <div className="flex items-center gap-5">
          <ul className="flex flex-wrap gap-4 text-xs text-muted">
            {legend.map((l) => <li key={l.key} className="flex items-center gap-1.5">{l.swatch}{l.key}</li>)}
          </ul>
          <button type="button" onClick={() => setTable(!table)} className="font-display text-[10px] uppercase tracking-widest text-subtle hover:text-fg">
            {table ? "Show chart" : "Show table"}
          </button>
        </div>
      </figcaption>

      {table ? (
        <div className="max-h-72 overflow-y-auto">
          <table className="w-full text-sm tabular-nums">
            <thead className="sticky top-0 bg-ink text-left font-display text-[10px] uppercase tracking-[0.15em] text-subtle">
              <tr>
                <th className="py-1.5 pr-3">#</th>
                <th className="py-1.5 pr-3">Exit</th>
                <th className="py-1.5 pr-3 text-right">Balance</th>
                <th className="py-1.5 pr-3 text-right">Max-loss level</th>
                <th className="py-1.5 text-right">Room</th>
              </tr>
            </thead>
            <tbody>
              {points.map((p) => (
                <tr key={p.n} className="border-t border-line">
                  <td className="py-1.5 pr-3 text-subtle">{p.n || "–"}</td>
                  <td className="py-1.5 pr-3">{p.label}</td>
                  <td className="py-1.5 pr-3 text-right">{usd(p.balance)}</td>
                  <td className="py-1.5 pr-3 text-right">{p.level == null ? "—" : usd(p.level)}</td>
                  <td className="py-1.5 text-right">{p.level == null ? "—" : usd(p.balance - p.level)}</td>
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
          aria-label={`Balance over ${points.length - 1} exits, now ${usd(last.balance)}${last.level != null ? `, with the max-loss level at ${usd(last.level)}` : ""}. Use the arrow keys to step through exits, or show the table.`}
          className="relative touch-pan-y outline-none focus-visible:outline focus-visible:outline-1 focus-visible:outline-ice"
          onPointerMove={(e) => pick(e.clientX)}
          onPointerDown={(e) => pick(e.clientX)}
          onPointerLeave={() => setActive(null)}
          onBlur={() => setActive(null)}
          onKeyDown={(e) => {
            if (e.key === "ArrowRight") { e.preventDefault(); setActive(Math.min(points.length - 1, (active ?? -1) + 1)); }
            if (e.key === "ArrowLeft") { e.preventDefault(); setActive(Math.max(0, (active ?? points.length) - 1)); }
            if (e.key === "Escape") setActive(null);
          }}
        >
          <svg width={width} height={H} className="block overflow-visible">
            {ticks.map((v) => (
              <g key={v}>
                <line x1={M.left} x2={M.left + pw} y1={y(v)} y2={y(v)} strokeWidth={1} shapeRendering="crispEdges" stroke="var(--color-viz-grid)" />
                <text x={M.left - 10} y={y(v)} dy="0.32em" textAnchor="end" className="fill-subtle text-[11px] tabular-nums">{compact(v)}</text>
              </g>
            ))}
            <line x1={M.left} x2={M.left + pw} y1={y(start)} y2={y(start)} stroke="var(--color-viz-axis)" strokeWidth={1} shapeRendering="crispEdges" />
            <text x={M.left + pw + 8} y={y(start)} dy="0.32em" className="fill-subtle text-[11px]">Start</text>
            {target != null && (
              <>
                <line x1={M.left} x2={M.left + pw} y1={y(target)} y2={y(target)} stroke="var(--color-muted)" strokeWidth={1.5} strokeDasharray="1 4" strokeLinecap="round" />
                <text x={M.left + pw + 8} y={y(target)} dy="0.32em" className="fill-muted text-[11px]">Target</text>
              </>
            )}
            {xTicks.map((n) => (
              <text key={n} x={x(n)} y={H - 8} textAnchor={n === N ? "end" : n === 1 ? "start" : "middle"} className="fill-subtle text-[11px]">{points[n].label}</text>
            ))}
            {levelLine && <path d={levelLine} fill="none" stroke="var(--color-viz-neg)" strokeWidth={2} strokeDasharray="6 4" />}
            <path d={balanceLine} fill="none" stroke="var(--color-viz-pos)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            <circle cx={x(last.n)} cy={y(last.balance)} r={4} fill="var(--color-viz-pos)" stroke={SURFACE} strokeWidth={2} />
            {points.length > 1 && <text x={x(last.n) + 10} y={y(last.balance)} dy="0.32em" className="fill-fg text-xs font-semibold tabular-nums">{compact(last.balance)}</text>}
            {a && (
              <g>
                <line x1={x(a.n)} x2={x(a.n)} y1={M.top} y2={M.top + ph} stroke="var(--color-viz-axis)" strokeWidth={1} shapeRendering="crispEdges" />
                <circle cx={x(a.n)} cy={y(a.balance)} r={4.5} fill="var(--color-viz-pos)" stroke={SURFACE} strokeWidth={2} />
              </g>
            )}
          </svg>
          {a && (
            <div className="pointer-events-none absolute z-10 min-w-44 border border-line-strong bg-ink/95 px-3 py-2 text-xs shadow-lg"
              style={{ left: Math.min(x(a.n) + 12, width - 200), top: Math.max(0, y(a.balance) - 84) }}>
              <div className="text-sm font-semibold tabular-nums text-fg">{usd(a.balance)}</div>
              <div className="mt-0.5 text-muted">{a.n ? `Exit ${a.n} · ${a.label}` : "Start"}</div>
              {a.level != null && (
                <div className="mt-1 flex items-center gap-2 text-muted">
                  <span className="inline-block w-3 border-t-2 border-dashed" style={{ borderColor: "var(--color-viz-neg)" }} />
                  Level <span className="tabular-nums text-fg">{usd(a.level)}</span> · room <span className="tabular-nums text-fg">{usd(a.balance - a.level)}</span>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </figure>
  );
}

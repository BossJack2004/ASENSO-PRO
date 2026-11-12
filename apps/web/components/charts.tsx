/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

/**
 * Charts for the owner's pages. Plain SVG, no chart library, so pages stay
 * light on slow phones. Every chart:
 * - draws in once on first view and does not move after that unless the data changes;
 * - shows a tooltip on hover or tap, with a hit area bigger than the mark;
 * - uses one y-axis, thin marks and recessive grid lines;
 * - keeps text in ink colors, never in the series color;
 * - skips animation under reduced motion.
 * Series colors follow the entity (sales is always blue, expenses always
 * orange, profit always teal), from a palette checked for color blindness.
 */
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { peso } from "@/lib/format";

export const SERIES = { sales: "#1D4ED8", expenses: "#FC5E00", profit: "#0F9D8A", other: "#8B5CF6" } as const;
/** Fixed order for categories (payments, expense types). The 7th and later fold into "Other". */
export const CATEGORICAL = ["#1D4ED8", "#FC5E00", "#0F9D8A", "#8B5CF6", "#D6336C", "#B08900"];
const OTHER = "#94A3B8";

const reduced = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.round(e.contentRect.width)));
    ro.observe(el);
    setW(Math.round(el.getBoundingClientRect().width));
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

/** Counts up to the value once, then follows changes smoothly. */
export function useCountUp(value: number, ms = 900) {
  const [shown, setShown] = useState(reduced() ? value : 0);
  const from = useRef(shown);
  useEffect(() => {
    if (reduced()) return setShown(value);
    const start = performance.now();
    const a = from.current;
    let raf = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - start) / ms);
      const e = 1 - Math.pow(1 - k, 3);
      const v = a + (value - a) * e;
      setShown(v);
      from.current = v;
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value, ms]);
  return shown;
}

/** Short peso for axis labels: ₱1.2k, ₱3.4M. */
export function pesoShort(c: number) {
  const p = c / 100;
  const a = Math.abs(p);
  if (a >= 1_000_000) return `₱${(p / 1_000_000).toFixed(a >= 10_000_000 ? 0 : 1)}M`;
  if (a >= 1_000) return `₱${(p / 1_000).toFixed(a >= 10_000 ? 0 : 1)}k`;
  return `₱${Math.round(p)}`;
}

function niceTicks(min: number, max: number, count = 4) {
  if (max === min) max = min + 1;
  const span = max - min;
  const step0 = span / count;
  const mag = Math.pow(10, Math.floor(Math.log10(step0)));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= step0) ?? step0;
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const out: number[] = [];
  for (let v = lo; v <= hi + step / 2; v += step) out.push(Math.round(v));
  return out;
}

// ---------------------------------------------------------------------------
// KPI tile
// ---------------------------------------------------------------------------

export function Kpi({ label, value, previous, format = peso, goodWhenUp = true, note, accent }: { label: string; value: number; previous?: number; format?: (n: number) => string; goodWhenUp?: boolean; note?: ReactNode; accent?: string }) {
  const shown = useCountUp(value);
  const delta = previous === undefined || previous === 0 ? null : ((value - previous) / Math.abs(previous)) * 100;
  const up = delta !== null && delta >= 0;
  const good = delta === null ? null : up === goodWhenUp;
  return (
    <div className="rounded-2xl border border-line bg-white p-4">
      <div className="flex items-center gap-2 text-sm text-slate-600">
        {accent && <span className="h-2.5 w-2.5 rounded-full" style={{ background: accent }} aria-hidden="true" />}
        {label}
      </div>
      <div className="mt-1 text-[clamp(0.95rem,4.1vw,1.5rem)] font-bold leading-tight tracking-tight text-navy tabular-nums whitespace-nowrap md:text-[28px]">{format(Math.round(shown))}</div>
      <div className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
        {delta !== null && (
          <span className={`inline-flex items-center gap-0.5 font-semibold ${good ? "text-green-700" : "text-red-700"}`}>
            <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true" className={up ? "" : "rotate-180"}><path d="M5 1 9 7H1z" fill="currentColor" /></svg>
            {Math.abs(delta).toFixed(Math.abs(delta) < 10 ? 1 : 0)}%
            <span className="sr-only">{up ? "up" : "down"} from the period before</span>
          </span>
        )}
        {delta !== null && <span>vs period before</span>}
        {note}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Line and area over time
// ---------------------------------------------------------------------------

export interface LineSeries {
  key: string;
  label: string;
  color: string;
  values: number[];
  /** Fill under the line. Use for one series at most. */
  area?: boolean;
}

export function TimeChart({ labels, series, height = 240, format = peso, ariaLabel }: { labels: string[]; series: LineSeries[]; height?: number; format?: (n: number) => string; ariaLabel: string }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const id = useId().replace(/:/g, "");
  const pad = { l: 48, r: 12, t: 12, b: 26 };
  const w = Math.max(240, width);
  const iw = w - pad.l - pad.r;
  const ih = height - pad.t - pad.b;
  const all = series.flatMap((s) => s.values);
  const ticks = niceTicks(Math.min(0, ...all), Math.max(1, ...all));
  const y0 = ticks[0];
  const y1 = ticks[ticks.length - 1];
  const n = labels.length;
  const x = (i: number) => pad.l + (n <= 1 ? iw / 2 : (i / (n - 1)) * iw);
  const y = (v: number) => pad.t + ih - ((v - y0) / (y1 - y0)) * ih;
  const path = (vals: number[]) => vals.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(" ");
  const every = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(iw / 64))));
  const dataKey = series.map((s) => s.values.join(",")).join("|");

  const pick = (clientX: number) => {
    const el = ref.current;
    if (!el || n === 0) return;
    const px = clientX - el.getBoundingClientRect().left;
    setHover(Math.max(0, Math.min(n - 1, Math.round(((px - pad.l) / iw) * (n - 1)))));
  };

  return (
    <div className="relative" ref={ref}>
      <svg width={w} height={height} role="img" aria-label={ariaLabel} className="block touch-pan-y" onPointerMove={(e) => pick(e.clientX)} onPointerDown={(e) => pick(e.clientX)} onPointerLeave={() => setHover(null)}>
        <defs>
          {series.filter((s) => s.area).map((s) => (
            <linearGradient key={s.key} id={`${id}-${s.key}`} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" stopColor={s.color} stopOpacity="0.18" />
              <stop offset="1" stopColor={s.color} stopOpacity="0" />
            </linearGradient>
          ))}
        </defs>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={w - pad.r} y1={y(t)} y2={y(t)} stroke={t === 0 ? "#94A3B8" : "#E5E9F0"} strokeWidth="1" />
            <text x={pad.l - 8} y={y(t)} dy="0.32em" textAnchor="end" className="fill-slate-500 text-[11px] tabular-nums">{pesoShort(t)}</text>
          </g>
        ))}
        {labels.map((l, i) => (i % every === 0 || i === n - 1) && (n - 1 - i >= every || i === n - 1) ? <text key={l} x={x(i)} y={height - 6} textAnchor={n > 1 && i === 0 ? "start" : n > 1 && i === n - 1 ? "end" : "middle"} className="fill-slate-500 text-[11px]">{l}</text> : null)}
        <g key={dataKey}>
          {series.map((s) => (
            <g key={s.key}>
              {s.area && n > 1 && <path d={`${path(s.values)} L${x(n - 1)} ${y(Math.max(0, y0))} L${x(0)} ${y(Math.max(0, y0))} Z`} fill={`url(#${id}-${s.key})`} className="ap-chart-fade" />}
              <path d={path(s.values)} fill="none" stroke={s.color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" pathLength={1} className="ap-chart-draw" />
              {n === 1 && <circle cx={x(0)} cy={y(s.values[0])} r="4" fill={s.color} />}
            </g>
          ))}
        </g>
        {hover !== null && (
          <g pointerEvents="none">
            <line x1={x(hover)} x2={x(hover)} y1={pad.t} y2={pad.t + ih} stroke="#94A3B8" strokeDasharray="3 3" />
            {series.map((s) => <circle key={s.key} cx={x(hover)} cy={y(s.values[hover])} r="4.5" fill={s.color} stroke="#fff" strokeWidth="2" />)}
          </g>
        )}
      </svg>
      {hover !== null && (
        <div className="pointer-events-none absolute top-2 z-10 min-w-40 rounded-xl border border-line bg-white px-3 py-2 text-xs shadow-lg" style={{ left: Math.min(Math.max(8, x(hover) - 80), w - 176) }}>
          <div className="mb-1 font-semibold text-navy">{labels[hover]}</div>
          {series.map((s) => (
            <div key={s.key} className="flex items-center justify-between gap-4">
              <span className="flex items-center gap-1.5 text-slate-600"><span className="h-2 w-2 rounded-full" style={{ background: s.color }} />{s.label}</span>
              <span className="font-semibold tabular-nums text-slate-900">{format(s.values[hover])}</span>
            </div>
          ))}
        </div>
      )}
      {series.length > 1 && (
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600" aria-hidden="true">
          {series.map((s) => <span key={s.key} className="flex items-center gap-1.5"><span className="h-0.5 w-4 rounded" style={{ background: s.color }} />{s.label}</span>)}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Horizontal bars: best sellers, expense categories
// ---------------------------------------------------------------------------

export function BarList({ rows, color = SERIES.sales, format = peso, empty = "Nothing yet" }: { rows: { label: string; value: number; note?: string }[]; color?: string; format?: (n: number) => string; empty?: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  const [on, setOn] = useState(reduced());
  useEffect(() => {
    const t = requestAnimationFrame(() => setOn(true));
    return () => cancelAnimationFrame(t);
  }, []);
  if (!rows.length) return <p className="py-6 text-center text-sm text-slate-500">{empty}</p>;
  return (
    <ul className="space-y-3">
      {rows.map((r, i) => (
        <li key={r.label} title={`${r.label}: ${format(r.value)}`}>
          <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 truncate text-slate-800">{r.label}</span>
            <span className="shrink-0 font-semibold tabular-nums text-slate-900">{format(r.value)}{r.note && <span className="ml-2 font-normal text-slate-500">{r.note}</span>}</span>
          </div>
          <div className="h-2 rounded-full bg-page">
            <div className="h-2 rounded-full transition-[width] duration-700 ease-out" style={{ width: on ? `${Math.max(2, (r.value / max) * 100)}%` : "0%", background: color, transitionDelay: `${i * 50}ms` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

// ---------------------------------------------------------------------------
// Donut: share of a whole (payments, expense types)
// ---------------------------------------------------------------------------

export function Donut({ rows, format = peso, centerLabel }: { rows: { label: string; value: number }[]; format?: (n: number) => string; centerLabel: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const data = useMemo(() => {
    const sorted = [...rows].filter((r) => r.value > 0);
    if (sorted.length <= CATEGORICAL.length) return sorted.map((r, i) => ({ ...r, color: CATEGORICAL[i] }));
    const head = sorted.slice(0, CATEGORICAL.length - 1).map((r, i) => ({ ...r, color: CATEGORICAL[i] }));
    return [...head, { label: "Other", value: sorted.slice(CATEGORICAL.length - 1).reduce((s, r) => s + r.value, 0), color: OTHER }];
  }, [rows]);
  const total = data.reduce((s, r) => s + r.value, 0);
  const R = 70, r0 = 48, C = 2 * Math.PI * ((R + r0) / 2);
  let acc = 0;
  if (!total) return <p className="py-6 text-center text-sm text-slate-500">Nothing yet</p>;
  const h = hover !== null ? data[hover] : null;
  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-center">
      <svg viewBox="0 0 160 160" className="h-40 w-40 shrink-0 -rotate-90" role="img" aria-label={`${centerLabel}: ${data.map((d) => `${d.label} ${format(d.value)}`).join(", ")}`}>
        {data.map((d, i) => {
          const len = (d.value / total) * C;
          const gap = data.length > 1 ? Math.min(2, len / 2) : 0;
          const el = (
            <circle key={d.label} cx="80" cy="80" r={(R + r0) / 2} fill="none" stroke={d.color} strokeWidth={hover === i ? R - r0 + 6 : R - r0} strokeDasharray={`${Math.max(0, len - gap)} ${C}`} strokeDashoffset={-acc} className="ap-chart-fade cursor-pointer transition-[stroke-width]" style={{ animationDelay: `${i * 60}ms` }} onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)} onPointerDown={() => setHover(i)} />
          );
          acc += len;
          return el;
        })}
        <g className="rotate-90" style={{ transformOrigin: "80px 80px" }}>
          <text x="80" y="74" textAnchor="middle" className="fill-slate-500 text-[10px]">{h ? h.label : centerLabel}</text>
          <text x="80" y="92" textAnchor="middle" className="fill-slate-900 text-[15px] font-bold tabular-nums">{pesoShort(h ? h.value : total)}</text>
        </g>
      </svg>
      <ul className="w-full space-y-1.5 text-sm">
        {data.map((d, i) => (
          <li key={d.label} className={`flex items-center justify-between gap-3 rounded-lg px-2 py-1 ${hover === i ? "bg-page" : ""}`} onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)}>
            <span className="flex min-w-0 items-center gap-2"><span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: d.color }} /><span className="truncate text-slate-800 first-letter:uppercase">{d.label.replace(/_/g, " ")}</span></span>
            <span className="shrink-0 tabular-nums text-slate-900">{format(d.value)} <span className="text-slate-500">{Math.round((d.value / total) * 100)}%</span></span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Busy hours: day of week by hour of day
// ---------------------------------------------------------------------------

const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function Heatmap({ grid }: { grid: number[][] }) {
  const [hover, setHover] = useState<{ d: number; h: number } | null>(null);
  // Hours that had any sale, so a café open 6 AM to 9 PM does not show empty nights.
  const used = Array.from({ length: 24 }, (_, h) => grid.some((row) => row[h] > 0));
  const firstH = Math.max(0, used.indexOf(true));
  const lastH = used.lastIndexOf(true) === -1 ? 23 : used.lastIndexOf(true);
  const hours = Array.from({ length: lastH - firstH + 1 }, (_, i) => firstH + i);
  const max = Math.max(1, ...grid.flat());
  const order = [1, 2, 3, 4, 5, 6, 0];
  const hl = (h: number) => `${h % 12 === 0 ? 12 : h % 12}${h < 12 ? "a" : "p"}`;
  const cell = hover ? grid[hover.d][hover.h] : null;
  return (
    <div>
      <div className="overflow-x-auto">
        <table className="border-separate border-spacing-[3px] text-[10px] text-slate-500" role="grid" aria-label="Sales by day and hour">
          <thead>
            <tr><th />{hours.map((h) => <th key={h} className="font-normal">{h % 3 === 0 || hours.length < 10 ? hl(h) : ""}</th>)}</tr>
          </thead>
          <tbody>
            {order.map((d) => (
              <tr key={d}>
                <th className="pr-1 text-left font-normal">{DOW[d]}</th>
                {hours.map((h) => {
                  const v = grid[d][h];
                  const k = v / max;
                  return <td key={h} className="h-6 w-6 min-w-6 cursor-pointer rounded-[4px] transition-transform hover:scale-110" style={{ background: v ? `color-mix(in oklab, #1D4ED8 ${Math.round(12 + k * 88)}%, #EEF2FA)` : "#F2F4F8" }} onPointerEnter={() => setHover({ d, h })} onPointerLeave={() => setHover(null)} onPointerDown={() => setHover({ d, h })} aria-label={`${DOW[d]} ${hl(h)}: ${peso(v)}`} />;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 min-h-5 text-xs text-slate-600">{hover ? <>{DOW[hover.d]} {hl(hover.h)} to {hl((hover.h + 1) % 24)}: <b className="text-slate-900 tabular-nums">{peso(cell)}</b></> : "Darker is busier. Tap a square for the amount."}</p>
    </div>
  );
}

/** A green dot that pulses while the page is refreshing on its own. */
export function LiveBadge({ at }: { at?: string | null }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((x) => x + 1), 15_000);
    return () => clearInterval(t);
  }, []);
  const secs = at ? Math.max(0, Math.round((Date.now() - Date.parse(at)) / 1000)) : null;
  return (
    <span className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-1 text-xs text-slate-600 ring-1 ring-line">
      <span className="relative flex h-2 w-2"><span className="ap-live absolute inline-flex h-full w-full rounded-full bg-green-500 opacity-60" /><span className="relative inline-flex h-2 w-2 rounded-full bg-green-600" /></span>
      <span>Live{secs !== null && <span className="tabular-nums">{`, updated ${secs < 60 ? "just now" : `${Math.round(secs / 60)} min ago`}`}</span>}</span>
    </span>
  );
}

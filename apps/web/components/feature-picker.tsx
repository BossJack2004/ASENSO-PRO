/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import { MODULES, TOOL_MODULES, availableTabs, TAB_LABELS, type TabId } from "@precodes/core";

const GROUPS: { title: string; ids: string[] }[] = [
  { title: "Selling", ids: ["credit", "daily_prices", "quotations", "container_deposits", "barcode", "variants", "modifiers", "combos", "bulk_pricing", "split_bill"] },
  { title: "Food and orders", ids: ["digital_menu", "tables", "kitchen_tickets", "order_queue", "pickup_numbers", "recipes", "delivery_platforms"] },
  { title: "Bookings and stays", ids: ["job_orders", "event_bookings", "memberships", "appointments", "rooms"] },
  { title: "Stock", ids: ["purchasing", "transfers", "delivery", "batches", "expiry"] },
  { title: "Staff", ids: ["staff_hr", "payroll"] },
  { title: "Money and growth", ids: ["expenses", "reports_pro", "taxes", "price_calculator", "own_brand"] },
];
const ALL: Record<string, { label: string; description: string }> = Object.fromEntries([...MODULES, ...TOOL_MODULES].map((m) => [m.id, { label: m.label, description: m.description }]));

/** Point of sale and basic stock come with every business; everything else is a tap. */
export function FeaturePicker({ on, setOn, compact = false }: { on: string[]; setOn: (ids: string[]) => void; compact?: boolean }) {
  const toggle = (id: string) => {
    let next = on.includes(id) ? on.filter((x) => x !== id) : [...on, id];
    // Payroll reads schedules and time records, so it brings them along.
    if (id === "payroll" && next.includes("payroll") && !next.includes("staff_hr")) next = [...next, "staff_hr"];
    if (id === "staff_hr" && !next.includes("staff_hr")) next = next.filter((x) => x !== "payroll");
    setOn(next);
  };
  return (
    <div className={`space-y-4 ${compact ? "" : "max-h-[46vh] overflow-y-auto pr-1"}`}>
      <div className="flex flex-wrap gap-2 text-sm"><span className="rounded-full bg-navy px-3 py-1 font-semibold text-white">Point of sale</span><span className="rounded-full bg-navy px-3 py-1 font-semibold text-white">Products and stock</span><span className="rounded-full bg-navy px-3 py-1 font-semibold text-white">Receipts and sales history</span><span className="self-center text-stone-500">always included</span></div>
      {GROUPS.map((g) => (
        <div key={g.title}>
          <p className="mb-2 text-sm font-semibold text-stone-500">{g.title}</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {g.ids.filter((id) => ALL[id]).map((id) => {
              const active = on.includes(id);
              return (
                <button key={id} type="button" role="checkbox" aria-checked={active} onClick={() => toggle(id)} className={`flex min-h-14 items-start gap-3 rounded-2xl border p-3 text-left transition active:scale-[0.99] ${active ? "border-navy bg-emerald-50 ring-1 ring-navy" : "border-stone-200 hover:border-navy/40"}`}>
                  <span className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-md border text-xs ${active ? "border-navy bg-navy text-white" : "border-stone-300"}`}>{active ? "✓" : ""}</span>
                  <span><span className="block text-sm font-semibold">{ALL[id].label}</span><span className="block text-xs text-stone-500">{ALL[id].description}</span></span>
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

/** Which screens show on the tablet, in order. */
export function ScreenPicker({ modules, tabs, setTabs }: { modules: string[]; tabs: TabId[]; setTabs: (t: TabId[]) => void }) {
  const avail = availableTabs(modules);
  const shown = tabs.filter((t) => avail.includes(t));
  const move = (t: TabId, d: -1 | 1) => {
    const i = shown.indexOf(t);
    const j = i + d;
    if (j < 0 || j >= shown.length) return;
    const n = [...shown];
    [n[i], n[j]] = [n[j], n[i]];
    setTabs(n);
  };
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {avail.map((t) => {
          const active = shown.includes(t);
          const must = t === "sell" || t === "settings";
          return <button key={t} type="button" disabled={must} aria-pressed={active} onClick={() => setTabs(active ? shown.filter((x) => x !== t) : [...shown, t])} className={`min-h-10 rounded-full px-4 text-sm font-semibold ${active ? "bg-navy text-white" : "bg-white text-stone-700 ring-1 ring-stone-300"} ${must ? "opacity-80" : ""}`}>{TAB_LABELS[t]}</button>;
        })}
      </div>
      <ol className="divide-y divide-stone-100 rounded-2xl border border-stone-200 bg-white">
        {shown.map((t, i) => (
          <li key={t} className="flex min-h-11 items-center gap-2 px-3 text-sm">
            <span className="w-5 text-stone-400 tabular-nums">{i + 1}</span>
            <span className="flex-1 font-medium">{TAB_LABELS[t]}</span>
            <button type="button" aria-label={`Move ${TAB_LABELS[t]} up`} className="grid size-9 place-items-center rounded-lg hover:bg-stone-100" onClick={() => move(t, -1)}>↑</button>
            <button type="button" aria-label={`Move ${TAB_LABELS[t]} down`} className="grid size-9 place-items-center rounded-lg hover:bg-stone-100" onClick={() => move(t, 1)}>↓</button>
          </li>
        ))}
      </ol>
    </div>
  );
}

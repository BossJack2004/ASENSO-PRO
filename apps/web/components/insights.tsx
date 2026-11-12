/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { qs, useApi, usePolling } from "@/lib/api";
import { manilaToday, peso } from "@/lib/format";
import { useMe } from "@/components/me";
import { Card, Skeleton } from "@/components/ui";
import { BarList, Donut, Heatmap, Kpi, LiveBadge, SERIES, TimeChart } from "@/components/charts";

const RANGES = [
  { id: "today", label: "Today" },
  { id: "7d", label: "7 days" },
  { id: "30d", label: "30 days" },
  { id: "month", label: "This month" },
  { id: "year", label: "This year" },
] as const;
type RangeId = (typeof RANGES)[number]["id"];

function range(id: RangeId) {
  const to = manilaToday();
  if (id === "today") return { from: to, to };
  if (id === "7d") return { from: manilaToday(-6), to };
  if (id === "30d") return { from: manilaToday(-29), to };
  if (id === "month") return { from: `${to.slice(0, 7)}-01`, to };
  return { from: `${to.slice(0, 4)}-01-01`, to };
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const dayLabel = (d: string) => `${MONTHS[Number(d.slice(5, 7)) - 1]} ${Number(d.slice(8, 10))}`;

/**
 * The owner's money picture: totals against the period before, sales,
 * expenses and profit over time, busy hours, best sellers, how customers pay
 * and where the money goes. Refreshes every 30 seconds while the tab is open.
 */
export function OwnerInsights() {
  const { branchId } = useMe();
  const [rid, setRid] = useState<RangeId>("7d");
  const r = range(rid);
  const ins = useApi<any>(`/insights${qs({ ...r, branchId })}`);
  usePolling(ins.reload, 30_000);
  const d = ins.data;

  // A year of days is too many points for a phone; show it by month.
  const chart = useMemo(() => {
    if (!d) return null;
    const s = d.series as { date: string; sales: number; expenses: number; profit: number }[];
    if (s.length <= 62) return { labels: s.map((x) => dayLabel(x.date)), sales: s.map((x) => x.sales), expenses: s.map((x) => x.expenses), profit: s.map((x) => x.profit) };
    const m = new Map<string, { sales: number; expenses: number; profit: number }>();
    for (const x of s) {
      const k = x.date.slice(0, 7);
      const c = m.get(k) ?? { sales: 0, expenses: 0, profit: 0 };
      c.sales += x.sales; c.expenses += x.expenses; c.profit += x.profit;
      m.set(k, c);
    }
    const keys = [...m.keys()];
    return { labels: keys.map((k) => MONTHS[Number(k.slice(5)) - 1]), sales: keys.map((k) => m.get(k)!.sales), expenses: keys.map((k) => m.get(k)!.expenses), profit: keys.map((k) => m.get(k)!.profit) };
  }, [d]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1" role="tablist" aria-label="Period">
          {RANGES.map((x) => (
            <button key={x.id} role="tab" aria-selected={rid === x.id} onClick={() => setRid(x.id)} className={`min-h-10 shrink-0 rounded-full px-4 text-sm font-semibold transition ${rid === x.id ? "bg-navy text-white" : "bg-white text-slate-700 ring-1 ring-line hover:ring-navy"}`}>{x.label}</button>
          ))}
        </div>
        <LiveBadge at={d?.updatedAt} />
      </div>

      {!d ? (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-28 rounded-2xl" />)}</div>
          <Skeleton className="h-72 rounded-2xl" />
        </>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Kpi label="Net sales" accent={SERIES.sales} value={d.kpis.netSales} previous={d.previousKpis.netSales} note={rid !== "today" ? undefined : <span>{d.today.lastSaleAt ? `last sale ${new Date(d.today.lastSaleAt).toLocaleTimeString("en-PH", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Manila" })}` : "no sales yet"}</span>} />
            <Kpi label="Profit" accent={SERIES.profit} value={d.kpis.profit} previous={d.previousKpis.profit} note={<span>{d.kpis.margin}% margin</span>} />
            <Kpi label="Expenses" accent={SERIES.expenses} value={d.kpis.expenses + d.kpis.payroll} previous={d.previousKpis.expenses + d.previousKpis.payroll} goodWhenUp={false} note={d.kpis.payroll ? <span>incl. payroll</span> : undefined} />
            <Kpi label="Transactions" value={d.kpis.transactions} previous={d.previousKpis.transactions} format={(n) => n.toLocaleString("en-PH")} note={<span>avg {peso(d.kpis.avgTicket)}</span>} />
          </div>

          <Card title="Sales, expenses and profit">
            {chart && <TimeChart ariaLabel="Sales, expenses and profit over time" labels={chart.labels} series={[{ key: "sales", label: "Net sales", color: SERIES.sales, values: chart.sales, area: true }, { key: "expenses", label: "Expenses", color: SERIES.expenses, values: chart.expenses }, { key: "profit", label: "Profit", color: SERIES.profit, values: chart.profit }]} />}
            <p className="mt-3 text-xs text-slate-500">Profit is net sales without VAT, less cost of goods, expenses and released payroll. Set product costs for an exact figure.</p>
          </Card>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card title="Best sellers" actions={<Link href="/reports" className="text-sm text-navy underline">All products</Link>}>
              <BarList rows={d.products.map((p: any) => ({ label: p.name, value: p.sales, note: `${Math.round(p.qty)} sold` }))} empty="No sales in this period" />
            </Card>
            <Card title="Busiest hours">
              <Heatmap grid={d.heat} />
            </Card>
            <Card title="How customers pay">
              <Donut rows={d.payments.map((p: any) => ({ label: p.method, value: p.amount }))} centerLabel="Collected" />
            </Card>
            <Card title="Where the money goes" actions={<Link href="/expenses" className="text-sm text-navy underline">Expenses</Link>}>
              <Donut rows={d.expenseCategories.map((c: any) => ({ label: c.category, value: c.amount }))} centerLabel="Spent" />
            </Card>
          </div>
        </>
      )}
    </div>
  );
}

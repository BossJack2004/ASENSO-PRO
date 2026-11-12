/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import { useState } from "react";
import { useApi } from "@/lib/api";
import { peso } from "@/lib/format";
import { Card, PageHeader, Select, Skeleton, Table } from "@/components/ui";
import { Kpi, SERIES, TimeChart } from "@/components/charts";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const ml = (m: string) => `${MONTHS[Number(m.slice(5)) - 1]} ${m.slice(2, 4)}`;

/** Money in from subscriptions, by month, with new and lost paying businesses. */
export default function Revenue() {
  const [months, setMonths] = useState(12);
  const d = useApi<any>(`/provider/revenue?months=${months}`).data;
  const m = d?.months ?? [];
  const sum = (k: string) => m.reduce((s: number, x: any) => s + x[k], 0);
  const last = m[m.length - 1], prev = m[m.length - 2];
  return (
    <div className="space-y-5">
      <PageHeader title="Revenue" description="Completed HitPay payments by month. Monthly recurring revenue counts active paid licenses, yearly plans divided by 12." actions={<Select value={months} onChange={(e) => setMonths(Number(e.target.value))} aria-label="Months">{[6, 12, 24].map((n) => <option key={n} value={n}>Last {n} months</option>)}</Select>} />
      {!d ? <Skeleton className="h-72 rounded-2xl" /> : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Kpi label="Monthly recurring revenue" accent={SERIES.profit} value={d.mrr} />
            <Kpi label="Collected this month" accent={SERIES.sales} value={last?.collected ?? 0} previous={prev?.collected} />
            <Kpi label="New paying this period" value={sum("newPaying")} format={(n) => String(n)} />
            <Kpi label="Lost this period" value={sum("lost")} format={(n) => String(n)} goodWhenUp={false} />
          </div>
          <Card title="Collected by month">
            <TimeChart ariaLabel="Collected by month" labels={m.map((x: any) => ml(x.month))} series={[{ key: "c", label: "Collected", color: SERIES.sales, values: m.map((x: any) => x.collected), area: true }]} />
          </Card>
          <Card title="By month">
            <Table rows={[...m].reverse()} columns={[{ key: "month", header: "Month", render: (r) => ml(r.month) }, { key: "collected", header: "Collected", align: "right", render: (r) => peso(r.collected) }, { key: "payments", header: "Payments", align: "right" }, { key: "signups", header: "Sign-ups", align: "right" }, { key: "newPaying", header: "New paying", align: "right" }, { key: "lost", header: "Lost", align: "right" }]} />
          </Card>
        </>
      )}
    </div>
  );
}

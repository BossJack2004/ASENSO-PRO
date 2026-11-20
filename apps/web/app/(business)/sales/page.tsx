/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useApi, qs } from "@/lib/api";
import { label, manilaTime, manilaToday, peso } from "@/lib/format";
import { useMe } from "@/components/me";
import { Badge, Card, Field, Input, LiveBadge, PageHeader, Table, statusTone } from "@/components/ui";

/** Manila date → UTC bounds for the sales list filter. */
const bounds = (day: string) => ({ from: new Date(`${day}T00:00:00+08:00`).toISOString(), to: new Date(new Date(`${day}T00:00:00+08:00`).getTime() + 86_400_000).toISOString() });

export default function SalesPage() {
  const router = useRouter();
  const { branchId, profile } = useMe();
  const isFreelance = profile.archetype === "freelance";
  const [day, setDay] = useState(manilaToday());
  const b = bounds(day);
  // Today's list refreshes by itself; past days do not change.
  const sales = useApi<any[]>(`/sales${qs({ branchId, from: b.from, to: b.to, limit: 500 })}`, { live: day === manilaToday() ? 15000 : undefined });
  return (
    <div className="space-y-6">
      <PageHeader title={profile.nav.sales} actions={day === manilaToday() ? <LiveBadge at={sales.updatedAt} /> : undefined} description={isFreelance ? "Every client invoice and payment recorded in your workspace." : "Every sale from every terminal, including ones made offline and synced later."} />
      <Card>
        <div className="mb-4 w-48">
          <Field label="Date"><Input type="date" value={day} onChange={(e) => setDay(e.target.value)} /></Field>
        </div>
        <Table
          rows={sales.data}
          onRowClick={(r) => router.push(`/sales/${r.id}`)}
          empty={`No ${profile.terms.salePlural.toLowerCase()} on this date`}
          columns={[
            { key: "doc_number", header: isFreelance ? "Invoice #" : "Number" },
            { key: "local_created_at", header: "Time", render: (r) => manilaTime(r.local_created_at) },
            ...(!isFreelance ? [{ key: "channel", header: "Order type", render: (r: any) => label(r.channel) }] : []),
            { key: "status", header: "Status", render: (r) => <Badge tone={statusTone(r.status)}>{label(r.status)}</Badge> },
            { key: "total", header: "Total", align: "right", render: (r) => peso(r.total) },
          ]}
        />
      </Card>
    </div>
  );
}

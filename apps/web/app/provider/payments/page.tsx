/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import { useApi } from "@/lib/api";
import { manilaTime, peso } from "@/lib/format";
import { Badge, Card, PageHeader, Stat, StatSkeleton, Table } from "@/components/ui";

export default function ProviderPayments() {
  const p = useApi<any[]>("/provider/payments");
  const done = p.data?.filter((x) => x.status === "completed") ?? [];
  const month = new Date().toISOString().slice(0, 7);
  return (
    <div className="space-y-6">
      <PageHeader title="Payments" description="Plan payments made online through HitPay. Each completed payment created and activated a license key." />
      {!p.data ? <StatSkeleton count={3} /> : (
        <div className="grid grid-cols-2 gap-3 md:gap-4 lg:grid-cols-3">
          <Stat label="Collected this month" value={peso(done.filter((x) => String(x.created_at).startsWith(month)).reduce((n, x) => n + x.amount, 0))} />
          <Stat label="Completed payments" value={done.length} />
          <Stat label="Waiting or failed" value={p.data.length - done.length} />
        </div>
      )}
      <Card>
        <Table rows={p.data} empty="No online payments yet." columns={[
          { key: "business_name", header: "Business", render: (r) => <><div className="font-medium">{r.business_name}</div><div className="text-xs text-stone-500">{r.plan_name}</div></> },
          { key: "amount", header: "Amount", align: "right", render: (r) => peso(r.amount) },
          { key: "status", header: "Status", render: (r) => <Badge tone={r.status === "completed" ? "good" : r.status === "pending" ? "warn" : "bad"}>{r.status}</Badge> },
          { key: "provider_payment_id", header: "HitPay ID", render: (r) => <span className="font-mono text-xs">{r.provider_payment_id ?? "–"}</span> },
          { key: "created_at", header: "Started", render: (r) => manilaTime(r.created_at) },
        ]} />
      </Card>
    </div>
  );
}

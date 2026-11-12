/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import { useApi } from "@/lib/api";
import { manilaTime } from "@/lib/format";
import { Card, PageHeader, Table } from "@/components/ui";

export default function ProviderAudit() {
  const logs = useApi<any[]>("/provider/audit");
  return (
    <div className="space-y-6">
      <PageHeader title="Provider audit log" description="Actions taken by Precodes staff, including every view of a support ticket." />
      <Card>
        <Table rows={logs.data} columns={[{ key: "created_at", header: "When", render: (r) => manilaTime(r.created_at) }, { key: "actor_user_id", header: "Staff", render: (r) => String(r.actor_user_id).slice(0, 8) }, { key: "action", header: "Action" }, { key: "entity_type", header: "Type" }, { key: "entity_id", header: "ID", render: (r) => String(r.entity_id ?? "").slice(0, 8) }, { key: "tenant_id", header: "Tenant", render: (r) => String(r.tenant_id ?? "").slice(0, 8) }]} />
      </Card>
    </div>
  );
}

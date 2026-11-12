/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import { useState } from "react";
import { useApi, qs } from "@/lib/api";
import { manilaTime } from "@/lib/format";
import { Card, Input, PageHeader, Table } from "@/components/ui";

export default function AuditPage() {
  const [entity, setEntity] = useState("");
  const logs = useApi<any[]>(`/audit-logs${qs({ entityType: entity })}`);
  return (
    <div className="space-y-6">
      <PageHeader title="Audit log" description="Every important change: who, what, when, and the values before and after. Secrets are removed before saving." />
      <Card>
        <Input className="mb-4 max-w-xs" placeholder="Filter by type (sale, product, expense…)" value={entity} onChange={(e) => setEntity(e.target.value)} />
        <Table rows={logs.data} columns={[{ key: "created_at", header: "When", render: (r) => manilaTime(r.created_at) }, { key: "action", header: "Action" }, { key: "entity_type", header: "Type" }, { key: "actor_type", header: "By" }, { key: "after_json", header: "Details", render: (r) => <code className="block max-w-md truncate text-xs">{r.after_json}</code> }, { key: "ip", header: "IP" }]} />
      </Card>
    </div>
  );
}

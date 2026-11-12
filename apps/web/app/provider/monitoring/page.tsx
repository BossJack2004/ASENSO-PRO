/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import { useApi } from "@/lib/api";
import { label, manilaTime } from "@/lib/format";
import { Badge, Card, PageHeader, Table, statusTone } from "@/components/ui";

export default function ProviderMonitoring() {
  const integ = useApi("/provider/monitoring/integrations");
  const sync = useApi<any[]>("/provider/monitoring/sync");
  return (
    <div className="space-y-6">
      <PageHeader title="Integrations & sync" />
      <Card title="Connectors">
        <Table rows={integ.data?.connectors} columns={[{ key: "business_name", header: "Business" }, { key: "platform", header: "Platform" }, { key: "environment", header: "Mode" }, { key: "status", header: "Status", render: (r) => <Badge tone={statusTone(r.status)}>{label(r.status)}</Badge> }, { key: "last_error", header: "Last error" }, { key: "updated_at", header: "Updated", render: (r) => manilaTime(r.updated_at) }]} />
      </Card>
      <Card title="Failed webhooks">
        <Table rows={integ.data?.failedWebhooks} empty="None" columns={[{ key: "received_at", header: "Received", render: (r) => manilaTime(r.received_at) }, { key: "platform", header: "Platform" }, { key: "environment", header: "Mode" }, { key: "status", header: "Status", render: (r) => <Badge tone={statusTone(r.status)}>{label(r.status)}</Badge> }, { key: "attempts", header: "Tries", align: "right" }, { key: "last_error", header: "Error" }]} />
      </Card>
      <Card title="Failed outbound jobs">
        <Table rows={integ.data?.failedJobs} empty="None" columns={[{ key: "updated_at", header: "When", render: (r) => manilaTime(r.updated_at) }, { key: "kind", header: "Job" }, { key: "status", header: "Status", render: (r) => <Badge tone={statusTone(r.status)}>{label(r.status)}</Badge> }, { key: "attempts", header: "Tries", align: "right" }, { key: "last_error", header: "Error" }]} />
      </Card>
      <Card title="Sync warnings and errors">
        <Table rows={sync.data} empty="None" columns={[{ key: "created_at", header: "When", render: (r) => manilaTime(r.created_at) }, { key: "tenant_id", header: "Tenant", render: (r) => String(r.tenant_id).slice(0, 8) }, { key: "level", header: "Level" }, { key: "entity", header: "Entity" }, { key: "message", header: "Message" }]} />
      </Card>
    </div>
  );
}

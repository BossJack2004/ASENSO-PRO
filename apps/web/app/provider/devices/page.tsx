/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import { api, useApi } from "@/lib/api";
import { manilaTime } from "@/lib/format";
import { Badge, Button, Card, PageHeader, Table, statusTone, useToast } from "@/components/ui";

export default function ProviderDevices() {
  const toast = useToast();
  const list = useApi<any[]>("/provider/devices");
  const set = async (d: any, status: "active" | "revoked") => {
    if (status === "revoked" && !confirm(`Revoke ${d.name} at ${d.business_name}?`)) return;
    await api(`/provider/devices/${d.id}/status`, { body: { status } });
    toast(`Device ${status}`);
    list.reload();
  };
  return (
    <div className="space-y-6">
      <PageHeader title="Devices" description="All registered terminals. Revoking ends the device's sessions; its local data stays on the device." />
      <Card>
        <Table rows={list.data} columns={[{ key: "business_name", header: "Business" }, { key: "terminal_code", header: "Code" }, { key: "name", header: "Name" }, { key: "platform", header: "Platform" }, { key: "app_version", header: "Version" }, { key: "last_seen_at", header: "Last seen", render: (r) => manilaTime(r.last_seen_at) }, { key: "status", header: "Status", render: (r) => <Badge tone={statusTone(r.status)}>{r.status}</Badge> }, { key: "x", header: "", render: (r) => (r.status === "active" ? <Button variant="ghost" onClick={() => set(r, "revoked")}>Revoke</Button> : <Button variant="ghost" onClick={() => set(r, "active")}>Reauthorize</Button>) }]} />
      </Card>
    </div>
  );
}

"use client";

import { useState } from "react";
import { api, useApi, qs } from "@/lib/api";
import { label, manilaTime } from "@/lib/format";
import { useMe } from "@/components/me";
import { Badge, Button, Card, Field, Input, Modal, PageHeader, Table, statusTone, useToast } from "@/components/ui";

export default function ProviderBusinesses() {
  const { can } = useMe();
  const toast = useToast();
  const [q, setQ] = useState("");
  const list = useApi<any[]>(`/provider/businesses${qs({ q })}`);
  const [sel, setSel] = useState<any | null>(null);
  const [reason, setReason] = useState("");

  const setStatus = async (status: "active" | "suspended") => {
    await api(`/provider/businesses/${sel.tenant_id}/status`, { body: { status, reason } });
    toast(`Business ${status}`);
    setSel(null);
    setReason("");
    list.reload();
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Businesses" />
      <Card>
        <Input className="mb-4 max-w-xs" placeholder="Search name or email" value={q} onChange={(e) => setQ(e.target.value)} />
        <Table rows={list.data} onRowClick={can("provider.businesses.manage") ? setSel : undefined} columns={[{ key: "name", header: "Business" }, { key: "owner_name", header: "Owner" }, { key: "email", header: "Email" }, { key: "business_type", header: "Type", render: (r) => label(r.business_type) }, { key: "deployment_mode", header: "Setup", render: (r) => label(r.deployment_mode) }, { key: "branches", header: "Branches", align: "right" }, { key: "terminals", header: "Terminals", align: "right" }, { key: "license_status", header: "License", render: (r) => <Badge tone={statusTone(r.license_status)}>{r.license_status}</Badge> }, { key: "status", header: "Account", render: (r) => <Badge tone={statusTone(r.status)}>{r.status}</Badge> }, { key: "created_at", header: "Joined", render: (r) => manilaTime(r.created_at) }]} />
      </Card>
      <Modal open={!!sel} title={sel?.name ?? ""} onClose={() => setSel(null)} footer={sel?.status === "active" ? <Button variant="danger" disabled={!reason} onClick={() => setStatus("suspended")}>Suspend</Button> : <Button disabled={!reason} onClick={() => setStatus("active")}>Reactivate</Button>}>
        <p className="text-sm">Suspending signs everyone out of the dashboards and stops cloud access. Terminals keep their data and pending sales. They switch to restricted mode when their offline authorization runs out.</p>
        <Field label="Reason (saved in the audit log)"><Input value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
      </Modal>
    </div>
  );
}

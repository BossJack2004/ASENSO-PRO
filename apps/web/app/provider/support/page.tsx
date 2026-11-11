"use client";

import { useState } from "react";
import { api, useApi } from "@/lib/api";
import { label, manilaTime } from "@/lib/format";
import { Badge, Card, Modal, PageHeader, Select, Table, statusTone } from "@/components/ui";

export default function ProviderSupport() {
  const list = useApi<any[]>("/provider/support/tickets");
  const [sel, setSel] = useState<string | null>(null);
  const t = useApi(sel ? `/provider/support/tickets/${sel}` : null);
  const setStatus = async (status: string) => {
    await api(`/provider/support/tickets/${sel}/status`, { body: { status } });
    t.reload();
    list.reload();
  };
  return (
    <div className="space-y-6">
      <PageHeader title="Support tickets" description="Diagnostics are visible only while the business has granted access. Each view is logged." />
      <Card>
        <Table rows={list.data} onRowClick={(r) => setSel(r.id)} columns={[{ key: "business_name", header: "Business" }, { key: "subject", header: "Subject" }, { key: "status", header: "Status", render: (r) => <Badge tone={statusTone(r.status)}>{label(r.status)}</Badge> }, { key: "access_granted_until", header: "Access until", render: (r) => manilaTime(r.access_granted_until) }, { key: "created_at", header: "Opened", render: (r) => manilaTime(r.created_at) }]} />
      </Card>
      <Modal open={!!sel} title={t.data?.subject ?? ""} onClose={() => setSel(null)} footer={<Select className="w-48" value={t.data?.status ?? ""} onChange={(e) => setStatus(e.target.value)}>{["open", "in_progress", "waiting_customer", "resolved", "closed"].map((s) => <option key={s} value={s}>{label(s)}</option>)}</Select>}>
        {t.data && (
          <>
            <p className="whitespace-pre-line text-sm">{t.data.body}</p>
            {t.data.note && <p className="rounded bg-amber-50 p-2 text-sm">{t.data.note}</p>}
            {t.data.device && <p className="text-sm">Device {t.data.device.terminal_code} · {t.data.device.platform} {t.data.device.app_version} · last seen {manilaTime(t.data.device.last_seen_at)}</p>}
            {t.data.syncLogs && <Table rows={t.data.syncLogs} empty="No sync errors" columns={[{ key: "created_at", header: "When", render: (r) => manilaTime(r.created_at) }, { key: "level", header: "Level" }, { key: "entity", header: "Entity" }, { key: "message", header: "Message" }]} />}
          </>
        )}
      </Modal>
    </div>
  );
}

/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import { useState } from "react";
import { api, useApi } from "@/lib/api";
import { label, manilaTime } from "@/lib/format";
import { Badge, Card, Modal, PageHeader, Select, Table, statusTone, useToast } from "@/components/ui";
import { Thread } from "@/components/thread";

export default function ProviderSupport() {
  const list = useApi<any[]>("/provider/support/tickets");
  const [sel, setSel] = useState<string | null>(null);
  const t = useApi<any>(sel ? `/provider/support/tickets/${sel}` : null);
  const toast = useToast();
  const [after, setAfter] = useState("waiting_customer");
  const reply = async (body: string) => {
    const r = await api<{ emailed: boolean }>(`/provider/support/tickets/${sel}/messages`, { body: { body, status: after } });
    toast(r.emailed ? "Reply sent and emailed to the business." : "Reply saved. Email is not set up, so the business sees it on their Support page.");
    t.reload();
    list.reload();
  };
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
            <Thread mine="provider" first={t.data} messages={t.data.messages ?? []} onSend={reply}>
              <Select className="w-52" value={after} onChange={(e) => setAfter(e.target.value)} aria-label="Status after reply">{["waiting_customer", "in_progress", "resolved"].map((s) => <option key={s} value={s}>Then: {label(s)}</option>)}</Select>
            </Thread>
            {t.data.note && <p className="rounded bg-amber-50 p-2 text-sm">{t.data.note}</p>}
            {t.data.device && <p className="text-sm">Device {t.data.device.terminal_code} · {t.data.device.platform} {t.data.device.app_version} · last seen {manilaTime(t.data.device.last_seen_at)}</p>}
            {t.data.syncLogs && <Table rows={t.data.syncLogs} empty="No sync errors" columns={[{ key: "created_at", header: "When", render: (r) => manilaTime(r.created_at) }, { key: "level", header: "Level" }, { key: "entity", header: "Entity" }, { key: "message", header: "Message" }]} />}
          </>
        )}
      </Modal>
    </div>
  );
}

/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import { useState } from "react";
import { api, useApi, qs } from "@/lib/api";
import { label, manilaTime, peso } from "@/lib/format";
import { useMe } from "@/components/me";
import { Badge, Button, Card, Modal, PageHeader, Select, Table, statusTone, useToast } from "@/components/ui";

export default function ShiftsPage() {
  const { can } = useMe();
  const toast = useToast();
  const [status, setStatus] = useState("closed");
  const list = useApi<any[]>(`/shifts${qs({ status })}`);
  const [sel, setSel] = useState<any | null>(null);
  const detail = useApi(sel ? `/shifts/${sel.id}` : null);

  const approve = async () => {
    await api(`/shifts/${sel.id}/approve`, { body: {} });
    toast("Shift approved");
    setSel(null);
    list.reload();
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Shifts" description="Closed shifts wait here for a manager to check the cash count." />
      <Card>
        <div className="mb-4 w-48"><Select value={status} onChange={(e) => setStatus(e.target.value)}><option value="closed">Waiting for approval</option><option value="open">Open now</option><option value="approved">Approved</option><option value="">All</option></Select></div>
        <Table rows={list.data} onRowClick={setSel} columns={[{ key: "opened_at", header: "Opened", render: (r) => manilaTime(r.opened_at) }, { key: "closed_at", header: "Closed", render: (r) => manilaTime(r.closed_at) }, { key: "status", header: "Status", render: (r) => <Badge tone={statusTone(r.status)}>{label(r.status)}</Badge> }, { key: "expected_cash", header: "Expected", align: "right", render: (r) => peso(r.expected_cash) }, { key: "actual_cash", header: "Counted", align: "right", render: (r) => peso(r.actual_cash) }, { key: "discrepancy", header: "Over / short", align: "right", render: (r) => <span className={r.discrepancy < 0 ? "text-red-700" : r.discrepancy > 0 ? "text-amber-700" : ""}>{peso(r.discrepancy)}</span> }]} />
      </Card>
      <Modal open={!!sel} title="Shift detail" onClose={() => setSel(null)} footer={sel?.status === "closed" && can("shifts.approve") ? <Button onClick={approve}>Approve</Button> : undefined}>
        {detail.data && (
          <>
            <Table rows={detail.data.movements} columns={[{ key: "created_at", header: "When", render: (r) => manilaTime(r.created_at) }, { key: "type", header: "Type", render: (r) => label(r.type) }, { key: "reason", header: "Reason" }, { key: "amount", header: "Amount", align: "right", render: (r) => peso(r.amount) }]} />
            <p className="text-sm">Expected in drawer: <b>{peso(detail.data.summary.expected)}</b>{detail.data.closing_note && <> · Note: {detail.data.closing_note}</>}</p>
          </>
        )}
      </Modal>
    </div>
  );
}

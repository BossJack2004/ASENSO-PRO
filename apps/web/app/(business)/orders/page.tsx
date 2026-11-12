/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import { useState } from "react";
import { api, useApi, usePolling, qs } from "@/lib/api";
import { label, manilaTime, peso } from "@/lib/format";
import { useMe } from "@/components/me";
import { Badge, Button, Card, Input, Modal, PageHeader, Select, Table, statusTone, useToast } from "@/components/ui";

/** Next status a merchant can set from each status. Platform-only steps (dispatch by rider) are still allowed for direct delivery. */
const NEXT: Record<string, string[]> = {
  new: ["accepted", "rejected"],
  pending_acceptance: ["accepted", "rejected"],
  accepted: ["preparing", "cancelled"],
  preparing: ["ready_for_pickup", "cancelled"],
  ready_for_pickup: ["dispatched", "completed"],
  dispatched: ["completed"],
};

export default function OrdersPage() {
  const { branchId } = useMe();
  const toast = useToast();
  const [status, setStatus] = useState("");
  const orders = useApi<any[]>(`/integrations/orders${qs({ status, branchId })}`);
  const [sel, setSel] = useState<any | null>(null);
  const [reason, setReason] = useState("");

  // New orders appear without a page refresh.
  usePolling(orders.reload, 30_000);

  const move = async (to: string) => {
    try {
      await api(`/integrations/orders/${sel.id}/status`, { body: { status: to, reason: reason || undefined } });
      toast(`Order ${label(to)}`);
      setSel(null);
      setReason("");
      orders.reload();
    } catch (e) {
      toast((e as Error).message, true);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Delivery orders" description="GrabFood, foodpanda and future platforms in one list. Refreshes every 20 seconds. If the internet is down, use the platform's merchant app until it is back." />
      <Card>
        <div className="mb-4 w-56"><Select value={status} onChange={(e) => setStatus(e.target.value)}><option value="">All statuses</option>{["new", "accepted", "preparing", "ready_for_pickup", "dispatched", "completed", "cancelled", "rejected"].map((s) => <option key={s} value={s}>{label(s)}</option>)}</Select></div>
        <Table rows={orders.data} onRowClick={setSel} empty="No orders" columns={[{ key: "placed_at", header: "Placed", render: (r) => manilaTime(r.placed_at) }, { key: "platform", header: "Platform", render: (r) => <>{r.platform} {r.isTest && <Badge tone="warn">TEST</Badge>}</> }, { key: "short_code", header: "Code" }, { key: "customer_name", header: "Customer" }, { key: "status", header: "Status", render: (r) => <Badge tone={statusTone(r.status)}>{label(r.status)}</Badge> }, { key: "gross_value", header: "Value", align: "right", render: (r) => peso(r.gross_value) }]} />
      </Card>
      <Modal open={!!sel} title={`${sel?.platform ?? ""} ${sel?.short_code ?? ""}${sel?.isTest ? " (test order)" : ""}`} onClose={() => setSel(null)} footer={<>{(NEXT[sel?.status] ?? []).map((s) => <Button key={s} variant={s === "rejected" || s === "cancelled" ? "danger" : "primary"} disabled={s === "rejected" && !reason} onClick={() => move(s)}>{label(s)}</Button>)}</>}>
        {sel && (
          <>
            <p className="text-sm">Platform order {sel.external_order_id} · {manilaTime(sel.placed_at)}</p>
            {sel.special_instructions && <p className="rounded bg-amber-50 p-2 text-sm">Note: {sel.special_instructions}</p>}
            <Table rows={sel.items} columns={[{ key: "name", header: "Item", render: (r) => <>{r.name}{!r.product_id && <Badge tone="bad">not mapped</Badge>}</> }, { key: "quantity", header: "Qty", align: "right" }, { key: "unit_price", header: "Price", align: "right", render: (r) => peso(r.unit_price) }]} />
            {(NEXT[sel.status] ?? []).includes("rejected") && <Input placeholder="Reason (required to reject)" value={reason} onChange={(e) => setReason(e.target.value)} />}
          </>
        )}
      </Modal>
    </div>
  );
}

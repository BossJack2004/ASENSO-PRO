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
import { manilaToday } from "@/lib/format";
import { useBranchRequired, useMe } from "@/components/me";
import { Badge, Button, Card, ErrorText, Field, Input, Modal, PageHeader, Select, Table, useToast } from "@/components/ui";

/**
 * Pharmacy batches. Sales take stock from the batch that expires first and
 * never from an expired batch. Expired stock stays counted until disposed.
 */
export default function BatchesPage() {
  const { branchId, prompt } = useBranchRequired();
  const { can } = useMe();
  const canAdjust = can("inventory.adjust");
  const toast = useToast();
  const [days, setDays] = useState("90");
  const list = useApi<any[]>(branchId ? `/inventory/batches${qs({ branchId, expiringWithinDays: days === "all" ? null : days, withStock: 1 })}` : null);
  const products = useApi<{ items: any[] }>(canAdjust ? "/products?limit=500" : null);
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ productId: "", batchNo: "", expiryDate: "", quantity: "" });
  const [error, setError] = useState<string | null>(null);

  if (!branchId) return <div><PageHeader title="Batches & expiry" />{prompt}</div>;
  const today = manilaToday();

  const receive = async () => {
    setError(null);
    try {
      await api("/inventory/batches", { body: { branchId, ...f, quantity: Number(f.quantity) } });
      toast("Batch received");
      setOpen(false);
      setF({ productId: "", batchNo: "", expiryDate: "", quantity: "" });
      list.reload();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const dispose = async (b: any) => {
    if (!confirm(`Remove ${b.remaining} ${b.unit} of ${b.product_name} batch ${b.batch_no} from stock as expired?`)) return;
    await api(`/inventory/batches/${b.id}/dispose`, { body: { type: "expired" } });
    list.reload();
  };
  const daysLeft = (d: string) => Math.round((Date.parse(d) - Date.parse(today)) / 86_400_000);

  return (
    <div className="space-y-6">
      <PageHeader title="Batches & expiry" description="Stock is sold from the batch that expires first. Expired batches are never sold; dispose of them here." actions={canAdjust ? <Button onClick={() => setOpen(true)}>Receive batch</Button> : undefined} />
      <Card>
        <div className="mb-4 w-56"><Select value={days} onChange={(e) => setDays(e.target.value)}><option value="30">Expiring within 30 days</option><option value="90">Expiring within 90 days</option><option value="180">Within 180 days</option><option value="all">All batches with stock</option></Select></div>
        <Table
          rows={list.data}
          empty="Nothing expiring in this period"
          columns={[
            { key: "product_name", header: "Product" },
            { key: "batch_no", header: "Batch" },
            { key: "expiry_date", header: "Expiry", render: (b) => <>{b.expiry_date} {b.expired ? <Badge tone="bad">expired</Badge> : daysLeft(b.expiry_date) <= 30 ? <Badge tone="warn">{daysLeft(b.expiry_date)} days</Badge> : null}</> },
            { key: "remaining", header: "In stock", align: "right", render: (b) => `${b.remaining} ${b.unit}` },
            { key: "x", header: "", render: (b) => (b.expired && canAdjust ? <Button variant="danger" onClick={() => dispose(b)}>Dispose</Button> : null) },
          ]}
        />
      </Card>
      <Modal open={open} title="Receive batch" onClose={() => setOpen(false)} footer={<Button onClick={receive} disabled={!f.productId || !f.batchNo || !f.expiryDate || !(Number(f.quantity) > 0)}>Receive</Button>}>
        <Field label="Product"><Select value={f.productId} onChange={(e) => setF({ ...f, productId: e.target.value })}><option value="">Choose…</option>{products.data?.items.filter((p) => p.track_stock).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>
        <Field label="Batch / lot number"><Input value={f.batchNo} onChange={(e) => setF({ ...f, batchNo: e.target.value })} /></Field>
        <Field label="Expiry date"><Input type="date" value={f.expiryDate} onChange={(e) => setF({ ...f, expiryDate: e.target.value })} /></Field>
        <Field label="Quantity"><Input type="number" step="any" value={f.quantity} onChange={(e) => setF({ ...f, quantity: e.target.value })} /></Field>
        <ErrorText>{error}</ErrorText>
      </Modal>
    </div>
  );
}

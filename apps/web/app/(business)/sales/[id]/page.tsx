/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import { use, useState } from "react";
import { api, useApi } from "@/lib/api";
import { label, manilaTime, peso } from "@/lib/format";
import { useMe } from "@/components/me";
import { Badge, Button, Card, ErrorText, Field, Input, Modal, PageHeader, Select, Table, statusTone, useToast } from "@/components/ui";

export default function SaleDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { can } = useMe();
  const toast = useToast();
  const sale = useApi(`/sales/${id}`);
  const [refundOpen, setRefundOpen] = useState(false);
  const [voidOpen, setVoidOpen] = useState(false);
  const [qty, setQty] = useState<Record<string, number>>({});
  const [reason, setReason] = useState("");
  const [method, setMethod] = useState("cash");
  const [toStock, setToStock] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const s = sale.data;

  const refund = async () => {
    setError(null);
    const items = Object.entries(qty).filter(([, q]) => q > 0).map(([saleItemId, quantity]) => ({ saleItemId, quantity }));
    try {
      const r = await api(`/sales/${id}/refunds`, { body: { idempotencyKey: crypto.randomUUID(), reason, method, returnToStock: toStock, items } });
      toast(`Refunded ${peso(r.amount)}`);
      setRefundOpen(false);
      sale.reload();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const voidSale = async () => {
    setError(null);
    try {
      await api(`/sales/${id}/void`, { body: { reason } });
      toast("Sale voided");
      setVoidOpen(false);
      sale.reload();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  if (!s) return <p className="text-sm text-stone-500">Loading…</p>;
  return (
    <div className="space-y-6">
      <PageHeader
        title={s.doc_number}
        description={`${manilaTime(s.local_created_at)} · ${label(s.channel)}`}
        actions={
          <>
            {can("refunds.approve") && s.status !== "voided" && s.status !== "refunded" && <Button variant="secondary" onClick={() => setRefundOpen(true)}>Refund</Button>}
            {can("voids.approve") && s.status === "completed" && <Button variant="danger" onClick={() => setVoidOpen(true)}>Void</Button>}
          </>
        }
      />
      <div className="flex gap-2"><Badge tone={statusTone(s.status)}>{label(s.status)}</Badge>{s.synced_at && <Badge>synced {manilaTime(s.synced_at)}</Badge>}</div>
      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="Items" className="lg:col-span-2">
          <Table rows={s.items} columns={[{ key: "name", header: "Item" }, { key: "quantity", header: "Qty", align: "right" }, { key: "unit_price", header: "Price", align: "right", render: (r) => peso(r.unit_price) }, { key: "discount", header: "Discount", align: "right", render: (r) => peso(r.discount) }, { key: "net", header: "Net", align: "right", render: (r) => peso(r.net) }, { key: "refunded_qty", header: "Refunded", align: "right" }]} />
        </Card>
        <Card title="Totals">
          <dl className="space-y-1 text-sm">
            {[
              ["Gross", s.gross_sales],
              ["Line discounts", -s.line_discounts],
              ["Order discount", -s.order_discount],
              ["SC/PWD VAT exemption", -s.sc_pwd_vat_removed],
              ["SC/PWD 20%", -s.sc_pwd_discount],
              ["Total", s.total],
              ["VATable sales", s.vatable_sales],
              ["VAT", s.vat_amount],
              ["VAT-exempt sales", s.vat_exempt_sales],
              ["Paid", s.paid],
              ["Change", s.change_due],
            ].map(([k, v]) => (
              <div key={k as string} className="flex justify-between"><dt className="text-stone-600">{k}</dt><dd className="tabular-nums">{peso(v as number)}</dd></div>
            ))}
          </dl>
        </Card>
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Payments">
          <Table rows={s.payments} columns={[{ key: "method", header: "Method", render: (r) => label(r.method) }, { key: "reference", header: "Reference" }, { key: "verification", header: "Checked", render: (r) => (r.verification === "manual" ? "typed by cashier" : "confirmed") }, { key: "amount", header: "Amount", align: "right", render: (r) => peso(r.amount) }]} />
        </Card>
        <Card title="Discounts, refunds, void">
          <Table rows={s.discounts} empty="No discounts" columns={[{ key: "kind", header: "Kind", render: (r) => r.kind.toUpperCase() }, { key: "holder_name", header: "Holder" }, { key: "id_number", header: "ID" }, { key: "amount", header: "Amount", align: "right", render: (r) => peso(r.amount) }]} />
          {s.refunds.length > 0 && <div className="mt-4"><Table rows={s.refunds} columns={[{ key: "doc_number", header: "Refund" }, { key: "reason", header: "Reason" }, { key: "amount", header: "Amount", align: "right", render: (r) => peso(r.amount) }]} /></div>}
          {s.void && <p className="mt-4 text-sm text-red-800">Voided {manilaTime(s.void.created_at)}: {s.void.reason}</p>}
        </Card>
      </div>

      <Modal open={refundOpen} title="Refund items" onClose={() => setRefundOpen(false)} footer={<Button onClick={refund} disabled={!reason || !Object.values(qty).some((q) => q > 0)}>Refund</Button>}>
        {s.items.map((i: any) => {
          const left = i.quantity - i.refunded_qty;
          return (
            <Field key={i.id} label={`${i.name} (up to ${left})`}>
              <Input type="number" min={0} max={left} step="any" value={qty[i.id] ?? 0} onChange={(e) => setQty({ ...qty, [i.id]: Math.min(left, Math.max(0, Number(e.target.value))) })} />
            </Field>
          );
        })}
        <Field label="Reason"><Input value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
        <Field label="Pay back by"><Select value={method} onChange={(e) => setMethod(e.target.value)}>{["cash", "gcash", "maya", "bank_transfer", "debit_card", "credit_card", "other"].map((m) => <option key={m} value={m}>{label(m)}</option>)}</Select></Field>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={toStock} onChange={(e) => setToStock(e.target.checked)} /> Return items to stock</label>
        <ErrorText>{error}</ErrorText>
      </Modal>
      <Modal open={voidOpen} title="Void sale" onClose={() => setVoidOpen(false)} footer={<Button variant="danger" onClick={voidSale} disabled={!reason}>Void sale</Button>}>
        <p className="text-sm">The sale stays in the records marked as voided. Stock and cash are reversed with new entries.</p>
        <Field label="Reason"><Input value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
        <ErrorText>{error}</ErrorText>
      </Modal>
    </div>
  );
}

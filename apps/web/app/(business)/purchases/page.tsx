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
import { label, manilaTime, peso, toCentavos } from "@/lib/format";
import { useBranchRequired, useMe } from "@/components/me";
import { Badge, Button, Card, ErrorText, Field, Input, Modal, PageHeader, Select, Table, statusTone, useToast } from "@/components/ui";

export default function PurchasesPage() {
  const { branchId, prompt } = useBranchRequired();
  const { can } = useMe();
  const canSuppliers = can("suppliers.manage");
  const canPurchases = can("purchases.manage");
  const toast = useToast();
  const suppliers = useApi<any[]>("/suppliers");
  const pos = useApi<any[]>(canPurchases ? "/purchases" : null);
  const products = useApi<{ items: any[] }>(canPurchases ? "/products?limit=500" : null);
  const [supOpen, setSupOpen] = useState(false);
  const [sup, setSup] = useState({ name: "", contact_person: "", contact_number: "", email: "", tin: "" });
  const [poOpen, setPoOpen] = useState(false);
  const [poSupplier, setPoSupplier] = useState("");
  const [poLines, setPoLines] = useState<{ productId: string; quantity: string; unitCost: string }[]>([{ productId: "", quantity: "", unitCost: "" }]);
  const [receiving, setReceiving] = useState<any | null>(null);
  const [receiveQty, setReceiveQty] = useState<Record<string, string>>({});
  const [invoiceRef, setInvoiceRef] = useState("");
  const [error, setError] = useState<string | null>(null);

  const saveSupplier = async () => {
    try {
      await api("/suppliers", { body: sup });
      setSupOpen(false);
      setSup({ name: "", contact_person: "", contact_number: "", email: "", tin: "" });
      suppliers.reload();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const savePo = async (submit: boolean) => {
    setError(null);
    const items = poLines.filter((l) => l.productId && Number(l.quantity) > 0).map((l) => ({ productId: l.productId, quantity: Number(l.quantity), unitCost: toCentavos(l.unitCost) ?? 0 }));
    if (!poSupplier || !items.length) return setError("Pick a supplier and at least one item");
    try {
      const r = await api("/purchases", { body: { branchId, supplierId: poSupplier, items, submit } });
      toast(`${r.poNumber} saved · ${peso(r.totalCost)}`);
      setPoOpen(false);
      setPoLines([{ productId: "", quantity: "", unitCost: "" }]);
      pos.reload();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  /** Purchase order items are not in the list response; we ask the user for quantities per product line by item id. */
  const openReceive = async (po: any) => {
    setReceiving({ ...po, items: null });
    setReceiveQty({});
    setInvoiceRef(po.supplier_invoice_ref ?? "");
    const detail = await api<any[]>(`/purchases/${po.id}/items`).catch(() => null);
    setReceiving({ ...po, items: detail });
  };

  const receive = async () => {
    setError(null);
    const items = Object.entries(receiveQty).filter(([, v]) => Number(v) > 0).map(([itemId, v]) => ({ itemId, quantity: Number(v) }));
    try {
      const r = await api(`/purchases/${receiving.id}/receive`, { body: { items, supplierInvoiceRef: invoiceRef || undefined } });
      toast(`Received. Order is now ${label(r.status)}.`);
      setReceiving(null);
      pos.reload();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const pname = (id: string) => products.data?.items.find((p) => p.id === id)?.name ?? id;

  return (
    <div className="space-y-6">
      <PageHeader title="Suppliers & purchases" description="Received stock enters the inventory ledger and updates product cost." actions={<>{canSuppliers && <Button variant="secondary" onClick={() => setSupOpen(true)}>Add supplier</Button>}{branchId && canPurchases && <Button onClick={() => setPoOpen(true)}>New purchase order</Button>}</>} />
      {prompt}
      {canPurchases && (
        <Card title="Purchase orders">
          <Table rows={pos.data} onRowClick={(r) => r.status !== "received" && r.status !== "cancelled" && openReceive(r)} columns={[{ key: "po_number", header: "PO" }, { key: "supplier_name", header: "Supplier" }, { key: "status", header: "Status", render: (r) => <Badge tone={statusTone(r.status)}>{label(r.status)}</Badge> }, { key: "created_at", header: "Created", render: (r) => manilaTime(r.created_at) }, { key: "total_cost", header: "Total", align: "right", render: (r) => peso(r.total_cost) }]} />
        </Card>
      )}
      <Card title="Suppliers">
        <Table rows={suppliers.data} columns={[{ key: "name", header: "Name" }, { key: "contact_person", header: "Contact" }, { key: "contact_number", header: "Phone" }, { key: "email", header: "Email" }, { key: "tin", header: "TIN" }]} />
      </Card>

      <Modal open={supOpen} title="Add supplier" onClose={() => setSupOpen(false)} footer={<Button onClick={saveSupplier} disabled={!sup.name}>Save</Button>}>
        {(["name", "contact_person", "contact_number", "email", "tin"] as const).map((k) => <Field key={k} label={label(k)}><Input value={sup[k]} onChange={(e) => setSup({ ...sup, [k]: e.target.value })} /></Field>)}
        <ErrorText>{error}</ErrorText>
      </Modal>

      <Modal open={poOpen} title="New purchase order" onClose={() => setPoOpen(false)} footer={<><Button variant="secondary" onClick={() => savePo(false)}>Save draft</Button><Button onClick={() => savePo(true)}>Save and mark ordered</Button></>}>
        <Field label="Supplier"><Select value={poSupplier} onChange={(e) => setPoSupplier(e.target.value)}><option value="">Choose…</option>{suppliers.data?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
        {poLines.map((l, i) => (
          <div key={i} className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            <div className="col-span-3"><Select value={l.productId} onChange={(e) => setPoLines(poLines.map((x, j) => (j === i ? { ...x, productId: e.target.value } : x)))}><option value="">Product…</option>{products.data?.items.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></div>
            <Input placeholder="Qty" type="number" step="any" value={l.quantity} onChange={(e) => setPoLines(poLines.map((x, j) => (j === i ? { ...x, quantity: e.target.value } : x)))} />
            <Input placeholder="Unit cost ₱" inputMode="decimal" value={l.unitCost} onChange={(e) => setPoLines(poLines.map((x, j) => (j === i ? { ...x, unitCost: e.target.value } : x)))} />
          </div>
        ))}
        <Button variant="ghost" onClick={() => setPoLines([...poLines, { productId: "", quantity: "", unitCost: "" }])}>Add line</Button>
        <ErrorText>{error}</ErrorText>
      </Modal>

      <Modal open={!!receiving} title={`Receive ${receiving?.po_number ?? ""}`} onClose={() => setReceiving(null)} footer={<Button onClick={receive}>Record received stock</Button>}>
        {receiving?.items === null && <p className="text-sm text-stone-500">Loading items…</p>}
        {receiving?.items?.map((it: any) => {
          const left = it.quantity_ordered - it.quantity_received;
          return <Field key={it.id} label={`${pname(it.product_id)}: ordered ${it.quantity_ordered}, received ${it.quantity_received}`}><Input type="number" step="any" min={0} max={left} placeholder={`up to ${left}`} value={receiveQty[it.id] ?? ""} onChange={(e) => setReceiveQty({ ...receiveQty, [it.id]: e.target.value })} /></Field>;
        })}
        <Field label="Supplier invoice / DR number"><Input value={invoiceRef} onChange={(e) => setInvoiceRef(e.target.value)} /></Field>
        <ErrorText>{error}</ErrorText>
      </Modal>
    </div>
  );
}

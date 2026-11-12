/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import { useState } from "react";
import { api, downloadCsv, useApi, qs } from "@/lib/api";
import { label, manilaTime, manilaToday, peso } from "@/lib/format";
import { useBranchRequired, useMe } from "@/components/me";
import { Badge, Button, Card, ErrorText, Field, Input, Modal, PageHeader, Select, Table, statusTone, useToast } from "@/components/ui";

const TYPES = { stock_in: "Stock in", stock_out: "Stock out", damaged: "Damaged", expired: "Expired", adjustment: "Correction (+/−)" };

export default function InventoryPage() {
  const { branchId, prompt } = useBranchRequired();
  const { branches, can, modules } = useMe();
  const toast = useToast();
  const inv = useApi<any[]>(branchId ? `/inventory${qs({ branchId })}` : null);
  const [filter, setFilter] = useState<"all" | "low">("all");
  const [move, setMove] = useState<any | null>(null);
  const [mType, setMType] = useState("stock_in");
  const [mQty, setMQty] = useState("");
  const [mReason, setMReason] = useState("");
  const [countOpen, setCountOpen] = useState(false);
  const [counts, setCounts] = useState<Record<string, string>>({});
  const [xferOpen, setXferOpen] = useState(false);
  const [xferTo, setXferTo] = useState("");
  const [xferItems, setXferItems] = useState<Record<string, string>>({});
  const [ledgerFor, setLedgerFor] = useState<any | null>(null);
  const ledger = useApi<any[]>(ledgerFor && branchId ? `/inventory/ledger${qs({ branchId, productId: ledgerFor.id })}` : null);
  const transfers = useApi<any[]>(branchId ? `/inventory/transfers${qs({ branchId })}` : null);
  const [error, setError] = useState<string | null>(null);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulk, setBulk] = useState<{ id: string; name: string; unit: string; qty: string }[]>([]);
  const [bulkReason, setBulkReason] = useState("");
  const [scan, setScan] = useState("");

  if (!branchId) return <div><PageHeader title="Inventory" />{prompt}</div>;
  const rows = (inv.data ?? []).filter((r) => r.track_stock && !r.archived_at && (filter === "all" || r.availability !== "available"));
  const valuation = rows.reduce((a, r) => a + r.valuation, 0);

  const saveMove = async () => {
    setError(null);
    const n = Number(mQty);
    if (!n || !mReason) return setError("Enter a quantity and a reason");
    const sign = mType === "stock_in" ? 1 : mType === "adjustment" ? 1 : -1;
    try {
      await api("/inventory/movements", { body: { branchId, type: mType, reason: mReason, items: [{ productId: move.id, quantity: mType === "adjustment" ? n : Math.abs(n) * sign }] } });
      toast("Recorded");
      setMove(null);
      inv.reload();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  /** Scanner or typed code: Enter adds the product, or adds 1 more if it is already listed. */
  const addScanned = () => {
    const code = scan.trim().toLowerCase();
    if (!code) return;
    const all = (inv.data ?? []).filter((r) => r.track_stock && !r.archived_at);
    const hit = all.find((r) => r.sku?.toLowerCase() === code || r.barcode?.toLowerCase() === code) ?? (all.filter((r) => r.name.toLowerCase().includes(code)).length === 1 ? all.find((r) => r.name.toLowerCase().includes(code)) : undefined);
    if (!hit) return toast("No single product matches that code or name", true);
    setBulk((b) => (b.some((x) => x.id === hit.id) ? b.map((x) => (x.id === hit.id ? { ...x, qty: String(Number(x.qty || 0) + 1) } : x)) : [...b, { id: hit.id, name: hit.name, unit: hit.unit, qty: "1" }]));
    setScan("");
  };
  const saveBulk = async () => {
    setError(null);
    const items = bulk.filter((b) => Number(b.qty) > 0).map((b) => ({ productId: b.id, quantity: Number(b.qty) }));
    if (!items.length || !bulkReason.trim()) return setError("Add items and enter the supplier or reference");
    try {
      await api("/inventory/movements", { body: { branchId, type: "stock_in", reason: bulkReason.trim(), items } });
      toast(`${items.length} item(s) added to stock`);
      setBulkOpen(false);
      setBulk([]);
      setBulkReason("");
      inv.reload();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const saveCount = async () => {
    const items = Object.entries(counts).filter(([, v]) => v !== "").map(([productId, v]) => ({ productId, counted: Number(v) }));
    if (!items.length) return;
    const r = await api("/inventory/counts", { body: { branchId, items } });
    toast(`Count saved. ${r.results.filter((x: any) => x.difference !== 0).length} item(s) corrected.`);
    setCountOpen(false);
    setCounts({});
    inv.reload();
  };

  const receiveTransfer = async (t: any) => {
    try {
      await api(`/inventory/transfers/${t.id}/receive`, { body: {} });
      toast("Transfer received into stock");
      transfers.reload();
      inv.reload();
    } catch (e) {
      toast((e as Error).message, true);
    }
  };

  const saveTransfer = async () => {
    setError(null);
    const items = Object.entries(xferItems).filter(([, v]) => Number(v) > 0).map(([productId, v]) => ({ productId, quantity: Number(v) }));
    try {
      await api("/inventory/transfers", { body: { fromBranchId: branchId, toBranchId: xferTo, items } });
      toast("Transfer sent. The other branch confirms when it arrives.");
      setXferOpen(false);
      setXferItems({});
      inv.reload();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Inventory"
        description="Stock is the sum of every recorded movement. Corrections are new entries; nothing is overwritten."
        actions={
          <>
            {can("inventory.adjust") && <Button onClick={() => (setBulkOpen(true), setError(null))}>Receive delivery</Button>}
            {can("inventory.adjust") && <Button variant="secondary" onClick={() => setCountOpen(true)}>Physical count</Button>}
            {can("inventory.transfer") && modules.includes("transfers") && branches.length > 1 && <Button variant="secondary" onClick={() => setXferOpen(true)}>Transfer to branch</Button>}
            <Button variant="secondary" onClick={() => downloadCsv(`/reports/inventory-movements${qs({ from: manilaToday(-30), to: manilaToday(), branchId })}`)}>Movements CSV (30 days)</Button>
          </>
        }
      />
      <div className="flex gap-2">
        <Button variant={filter === "all" ? "primary" : "secondary"} onClick={() => setFilter("all")}>All</Button>
        <Button variant={filter === "low" ? "primary" : "secondary"} onClick={() => setFilter("low")}>Low or out of stock</Button>
        <span className="ml-auto self-center text-sm text-stone-600">Value at cost: {peso(valuation)}</span>
      </div>
      {transfers.data && transfers.data.length > 0 && (
        <Card title="Transfers in transit">
          <Table
            rows={transfers.data}
            columns={[
              { key: "from_branch_name", header: "From" },
              { key: "to_branch_name", header: "To" },
              { key: "items", header: "Items", render: (t) => t.items.map((i: any) => `${inv.data?.find((p) => p.id === i.productId)?.name ?? "item"} × ${i.quantity}`).join(", ") },
              { key: "created_at", header: "Sent", render: (t) => manilaTime(t.created_at) },
              { key: "r", header: "", render: (t) => (t.to_branch_id === branchId && can("inventory.transfer") ? <Button variant="secondary" onClick={() => receiveTransfer(t)}>Receive</Button> : "on the way") },
            ]}
          />
        </Card>
      )}
      <Card>
        <Table
          rows={inv.data ? rows : undefined}
          onRowClick={can("inventory.adjust") ? (r) => (setMove(r), setMType("stock_in"), setMQty(""), setMReason("")) : (r) => setLedgerFor(r)}
          columns={[
            { key: "name", header: "Product" },
            { key: "sku", header: "SKU" },
            { key: "availability", header: "Status", render: (r) => <Badge tone={r.availability === "available" ? "good" : r.availability === "low_stock" ? "warn" : "bad"}>{label(r.availability)}</Badge> },
            { key: "on_hand", header: "On hand", align: "right", render: (r) => `${r.on_hand} ${r.unit}` },
            { key: "valuation", header: "Value", align: "right", render: (r) => peso(r.valuation) },
            { key: "history", header: "", render: (r) => <button className="text-sm text-emerald-800 underline" onClick={(e) => (e.stopPropagation(), setLedgerFor(r))}>History</button> },
          ]}
        />
      </Card>

      <Modal open={!!move} title={move?.name ?? ""} onClose={() => setMove(null)} footer={<Button onClick={saveMove}>Save</Button>}>
        <p className="text-sm text-stone-600">On hand: {move?.on_hand} {move?.unit}</p>
        <Field label="Movement"><Select value={mType} onChange={(e) => setMType(e.target.value)}>{Object.entries(TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
        <Field label="Quantity" hint={mType === "adjustment" ? "Use a minus sign to reduce" : undefined}><Input type="number" step="any" value={mQty} onChange={(e) => setMQty(e.target.value)} /></Field>
        <Field label="Reason / supplier / reference"><Input value={mReason} onChange={(e) => setMReason(e.target.value)} /></Field>
        <ErrorText>{error}</ErrorText>
      </Modal>

      <Modal open={bulkOpen} title="Receive delivery" onClose={() => setBulkOpen(false)} footer={<Button onClick={saveBulk}>Add {bulk.length} item(s) to stock</Button>}>
        <p className="text-sm text-stone-600">Scan each item with a barcode scanner, or type a SKU or name and press Enter. Scanning the same item again adds one more.</p>
        <Input autoFocus placeholder="Scan or type, then Enter" value={scan} onChange={(e) => setScan(e.target.value)} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addScanned())} />
        {bulk.map((b) => (
          <div key={b.id} className="grid grid-cols-[1fr_6rem_2rem] items-center gap-2 text-sm">
            <span>{b.name}</span>
            <Input type="number" step="any" min={0} value={b.qty} onChange={(e) => setBulk(bulk.map((x) => (x.id === b.id ? { ...x, qty: e.target.value } : x)))} aria-label={`Quantity of ${b.name} in ${b.unit}`} />
            <button onClick={() => setBulk(bulk.filter((x) => x.id !== b.id))} aria-label="Remove">✕</button>
          </div>
        ))}
        <Field label="Supplier / delivery receipt no."><Input value={bulkReason} onChange={(e) => setBulkReason(e.target.value)} /></Field>
        <ErrorText>{error}</ErrorText>
      </Modal>

      <Modal open={countOpen} title="Physical count" onClose={() => setCountOpen(false)} footer={<Button onClick={saveCount}>Save count</Button>}>
        <p className="text-sm text-stone-600">Enter what you counted. Leave blank to skip. The difference is recorded as a count correction.</p>
        {rows.map((r) => (
          <Field key={r.id} label={`${r.name} (system: ${r.on_hand} ${r.unit})`}>
            <Input type="number" step="any" value={counts[r.id] ?? ""} onChange={(e) => setCounts({ ...counts, [r.id]: e.target.value })} />
          </Field>
        ))}
      </Modal>

      <Modal open={xferOpen} title="Transfer stock" onClose={() => setXferOpen(false)} footer={<Button onClick={saveTransfer} disabled={!xferTo}>Send</Button>}>
        <Field label="To branch"><Select value={xferTo} onChange={(e) => setXferTo(e.target.value)}><option value="">Choose…</option>{branches.filter((b) => b.id !== branchId).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Select></Field>
        {rows.map((r) => (
          <Field key={r.id} label={`${r.name} (have ${r.on_hand})`}>
            <Input type="number" step="any" min={0} value={xferItems[r.id] ?? ""} onChange={(e) => setXferItems({ ...xferItems, [r.id]: e.target.value })} />
          </Field>
        ))}
        <ErrorText>{error}</ErrorText>
      </Modal>

      <Modal open={!!ledgerFor} title={`History: ${ledgerFor?.name ?? ""}`} onClose={() => setLedgerFor(null)}>
        <Table rows={ledger.data} columns={[{ key: "created_at", header: "When", render: (r) => manilaTime(r.created_at) }, { key: "movement_type", header: "Type", render: (r) => <Badge tone={statusTone(r.movement_type)}>{label(r.movement_type)}</Badge> }, { key: "reason", header: "Reason" }, { key: "quantity", header: "Qty", align: "right" }]} />
      </Modal>
    </div>
  );
}

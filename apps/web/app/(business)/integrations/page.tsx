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
import { useMe } from "@/components/me";
import { CpallyPanel } from "@/components/cpally";
import { Badge, Button, Card, ErrorText, Field, Input, Modal, PageHeader, Select, Table, statusTone, useToast } from "@/components/ui";

export default function IntegrationsPage() {
  const { branches } = useMe();
  const toast = useToast();
  const list = useApi<any[]>("/integrations");
  const products = useApi<{ items: any[] }>("/products?limit=500");
  const [connectOpen, setConnectOpen] = useState(false);
  const [c, setC] = useState({ platform: "grabfood", environment: "mock", deductionStage: "on_accept", autoAccept: false, apiKey: "" });
  const [sel, setSel] = useState<any | null>(null);
  const logs = useApi(sel ? `/integrations/${sel.id}/logs` : null);
  const unmapped = useApi(sel ? `/integrations/${sel.id}/unmapped` : null);
  const [store, setStore] = useState({ externalStoreId: "", branchId: "" });
  const [mapping, setMapping] = useState({ externalProductId: "", name: "", productId: "" });
  const [error, setError] = useState<string | null>(null);

  const connect = async () => {
    setError(null);
    try {
      await api("/integrations", { body: { platform: c.platform, environment: c.environment, deductionStage: c.deductionStage, autoAccept: c.autoAccept, credentials: c.apiKey ? { apiKey: c.apiKey } : {} } });
      setConnectOpen(false);
      list.reload();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const act = async (fn: () => Promise<unknown>, ok: string) => {
    setError(null);
    try {
      await fn();
      toast(ok);
      list.reload();
      logs.reload();
      unmapped.reload();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader title="GrabFood & foodpanda" description="Delivery orders land in the same inbox, stock and reports as in-store sales." actions={<Button onClick={() => setConnectOpen(true)}>Connect</Button>} />
      <div id="cpally" className="scroll-mt-20"><CpallyPanel /></div>
      <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">Production connections need official API access from GrabFood and foodpanda, which Precodes is still arranging. Mock mode works now: it runs test orders through the real order path so staff can practise. Test orders never move real stock and never appear in delivery financial reports.</p>
      <Card>
        <Table rows={list.data} onRowClick={setSel} empty="No connections yet" columns={[{ key: "platform", header: "Platform" }, { key: "environment", header: "Mode", render: (r) => <Badge tone={r.environment === "production" ? "good" : "warn"}>{r.environment}</Badge> }, { key: "status", header: "Status", render: (r) => <Badge tone={statusTone(r.status)}>{label(r.status)}</Badge> }, { key: "last_order_at", header: "Last order", render: (r) => manilaTime(r.last_order_at) }, { key: "pending_operations", header: "Pending", align: "right" }, { key: "failed_operations", header: "Failed", align: "right" }, { key: "last_error", header: "Last error" }]} />
      </Card>

      <Modal open={connectOpen} title="Connect a delivery platform" onClose={() => setConnectOpen(false)} footer={<Button onClick={connect}>Connect</Button>}>
        <Field label="Platform"><Select value={c.platform} onChange={(e) => setC({ ...c, platform: e.target.value })}><option value="grabfood">GrabFood</option><option value="foodpanda">foodpanda</option></Select></Field>
        <Field label="Mode"><Select value={c.environment} onChange={(e) => setC({ ...c, environment: e.target.value })}><option value="mock">Mock (test orders)</option><option value="sandbox">Sandbox</option><option value="production">Production</option></Select></Field>
        <Field label="Deduct stock when" hint="Cancelled orders put the stock back either way"><Select value={c.deductionStage} onChange={(e) => setC({ ...c, deductionStage: e.target.value })}><option value="on_accept">the order is accepted</option><option value="on_complete">the order is completed</option></Select></Field>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={c.autoAccept} onChange={(e) => setC({ ...c, autoAccept: e.target.checked })} /> Accept new orders automatically</label>
        <Field label="API key or credential" hint="Encrypted on the server. Never shown again."><Input type="password" value={c.apiKey} onChange={(e) => setC({ ...c, apiKey: e.target.value })} /></Field>
        <ErrorText>{error}</ErrorText>
      </Modal>

      <Modal open={!!sel} title={`${sel?.platform ?? ""} · ${sel?.environment ?? ""}`} onClose={() => setSel(null)}>
        <ErrorText>{error}</ErrorText>
        <h3 className="text-sm font-semibold">Stores</h3>
        <ul className="text-sm">{(JSON.parse(sel?.stores ?? "[]") as any[]).filter((s) => s.externalStoreId).map((s) => <li key={s.externalStoreId}>{s.externalStoreId} → {branches.find((b) => b.id === s.branchId)?.name}</li>)}</ul>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <Input placeholder="Platform store ID" value={store.externalStoreId} onChange={(e) => setStore({ ...store, externalStoreId: e.target.value })} />
          <Select value={store.branchId} onChange={(e) => setStore({ ...store, branchId: e.target.value })}><option value="">Branch…</option>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Select>
          <Button variant="secondary" onClick={() => act(() => api(`/integrations/${sel.id}/stores`, { body: store }), "Store linked")}>Link</Button>
        </div>

        <h3 className="pt-2 text-sm font-semibold">Menu mapping</h3>
        {unmapped.data && (
          <p className="text-sm text-stone-600">
            {unmapped.data.internalWithoutExternal.length} product(s) not on the platform menu · {unmapped.data.externalWithoutInternal.length} platform item(s) not linked
          </p>
        )}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Input placeholder="Platform item ID" value={mapping.externalProductId} onChange={(e) => setMapping({ ...mapping, externalProductId: e.target.value })} />
          <Input placeholder="Name on platform" value={mapping.name} onChange={(e) => setMapping({ ...mapping, name: e.target.value })} />
          <Select value={mapping.productId} onChange={(e) => setMapping({ ...mapping, productId: e.target.value })}><option value="">Product…</option>{products.data?.items.filter((p) => !p.is_ingredient).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select>
          <Button variant="secondary" onClick={() => act(() => api(`/integrations/${sel.id}/products`, { method: "PUT", body: { mappings: [mapping] } }), "Mapped")}>Map</Button>
        </div>

        {sel?.environment === "mock" && mapping.externalProductId && (
          <Button variant="secondary" onClick={() => act(() => api(`/integrations/${sel.id}/test-order`, { body: { items: [{ externalProductId: mapping.externalProductId, name: mapping.name || "Test item", quantity: 1, unitPrice: 10000 }] } }), "Test order sent. Check Delivery orders.")}>Send a test order for this item</Button>
        )}

        <h3 className="pt-2 text-sm font-semibold">Outbound jobs</h3>
        <Table rows={logs.data?.jobs} empty="None" columns={[{ key: "kind", header: "Job" }, { key: "status", header: "Status", render: (r) => <Badge tone={statusTone(r.status)}>{label(r.status)}</Badge> }, { key: "attempts", header: "Tries", align: "right" }, { key: "last_error", header: "Error" }, { key: "r", header: "", render: (r) => (r.status === "failed" || r.status === "dead_letter" ? <Button variant="ghost" onClick={() => act(() => api(`/integrations/jobs/${r.id}/retry`, { body: {} }), "Retried")}>Retry</Button> : null) }]} />
        <h3 className="pt-2 text-sm font-semibold">Log</h3>
        <Table rows={logs.data?.logs} empty="Empty" columns={[{ key: "created_at", header: "When", render: (r) => manilaTime(r.created_at) }, { key: "level", header: "Level" }, { key: "message", header: "Message" }]} />
        <div className="flex gap-2 pt-2">
          {sel?.status === "disconnected" ? null : <Button variant="danger" onClick={() => act(() => api(`/integrations/${sel.id}`, { method: "PATCH", body: { status: "disconnected" } }), "Disconnected; credentials revoked")}>Disconnect</Button>}
        </div>
      </Modal>
    </div>
  );
}

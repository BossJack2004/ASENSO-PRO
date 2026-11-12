/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { api, qs, useApi } from "@/lib/api";
import { manilaTime, peso, toCentavos } from "@/lib/format";
import { useBranchRequired, useMe } from "@/components/me";
import { Badge, Button, Card, ErrorText, Field, Input, Modal, PageHeader, Select, Skeleton, Stat, Table, useToast } from "@/components/ui";

const METHODS = ["cash", "gcash", "maya", "bank_transfer"];

/**
 * Container deposits for water refilling and LPG: who holds how many gallons
 * or tanks, deposit slips with a QR, and refunds when they come back.
 */
function Deposits() {
  const { branchId, prompt } = useBranchRequired();
  const { can } = useMe();
  const toast = useToast();
  const params = useSearchParams();
  const [q, setQ] = useState("");
  const [view, setView] = useState<"slips" | "holders">("slips");
  const list = useApi<any>(`/container-deposits${qs({ q: q || undefined })}`);
  const types = useApi<any[]>("/container-types");
  const [sel, setSel] = useState<string | null>(null);
  const one = useApi<any>(sel ? `/container-deposits/${sel}` : null);
  const [issuing, setIssuing] = useState(false);
  const [form, setForm] = useState({ typeId: "", quantity: "1", name: "", contact: "", method: "cash" });
  const [ret, setRet] = useState({ quantity: "1", deduction: "", method: "cash", note: "" });
  const [typeForm, setTypeForm] = useState<{ id?: string; name: string; deposit: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const openParam = params.get("open");
  useEffect(() => { if (openParam) setSel(openParam); }, [openParam]);

  const issue = async () => {
    setError(null);
    try {
      const d = await api("/container-deposits", { body: { branchId, typeId: form.typeId || types.data?.[0]?.id, quantity: Number(form.quantity), customerName: form.name.trim(), contactNumber: form.contact.trim() || undefined, method: form.method } });
      toast(`${d.number} saved. Print the deposit slip.`);
      setIssuing(false);
      setForm({ typeId: "", quantity: "1", name: "", contact: "", method: "cash" });
      list.reload();
      types.reload();
      window.open(`/deposits/${d.id}/slip`, "_blank");
    } catch (e) { setError((e as Error).message); }
  };
  const doReturn = async () => {
    setError(null);
    try {
      const r = await api(`/container-deposits/${sel}/return`, { body: { quantity: Number(ret.quantity), deduction: toCentavos(ret.deduction) || undefined, method: ret.method, note: ret.note || undefined } });
      toast(`Refund ${peso(r.refund)}. ${r.stillOut ? `${r.stillOut} still out.` : "All returned."}`);
      setRet({ quantity: "1", deduction: "", method: "cash", note: "" });
      list.reload(); one.reload(); types.reload();
    } catch (e) { setError((e as Error).message); }
  };
  const saveType = async () => {
    if (!typeForm) return;
    try {
      const body = { name: typeForm.name.trim(), depositAmount: toCentavos(typeForm.deposit) ?? 0 };
      if (typeForm.id) await api(`/container-types/${typeForm.id}`, { method: "PATCH", body });
      else await api("/container-types", { body });
      setTypeForm(null);
      types.reload();
    } catch (e) { toast((e as Error).message, true); }
  };

  if (prompt) return prompt;
  const d = list.data, x = one.data;
  const perEach = types.data?.find((t) => t.id === (form.typeId || types.data?.[0]?.id))?.deposit_amount ?? 0;
  return (
    <div className="space-y-4">
      <PageHeader title="Container deposits" description="Gallons and tanks out with customers, with a QR slip for each deposit." actions={<Button disabled={!types.data?.length} onClick={() => { setIssuing(true); setError(null); }}>New deposit slip</Button>} />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Containers out" value={d ? d.totals.containers : "…"} />
        <Stat label="Deposits held" value={d ? peso(d.totals.held) : "…"} note="Owed back when returned" />
      </div>
      <Card title="Container types" actions={can("products.manage") && <Button variant="secondary" onClick={() => setTypeForm({ name: "", deposit: "" })}>Add type</Button>}>
        {!types.data ? <Skeleton className="h-16" /> : types.data.length === 0 ? <p className="text-sm text-stone-600">Add your gallons or tanks first, for example "5-gal round, ₱250 deposit" or "11 kg tank, ₱1,500 deposit".</p> : (
          <ul className="flex flex-wrap gap-2">{types.data.map((t) => <li key={t.id}><button onClick={() => can("products.manage") && setTypeForm({ id: t.id, name: t.name, deposit: String(t.deposit_amount / 100) })} className="rounded-xl border border-stone-200 bg-white px-3 py-2 text-left text-sm"><b>{t.name}</b> · {peso(t.deposit_amount)} deposit · {t.out_count} out</button></li>)}</ul>
        )}
      </Card>
      <div className="flex flex-wrap items-center gap-2">
        {(["slips", "holders"] as const).map((v) => <button key={v} onClick={() => setView(v)} className={`rounded-full px-3 py-1.5 text-sm ${view === v ? "bg-navy text-white" : "border border-stone-300"}`}>{v === "slips" ? "Deposit slips" : "Who holds them"}</button>)}
        <Input className="w-full md:ml-auto md:w-72" placeholder="Slip number, name or phone" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {view === "slips" ? (
        <Table rows={d?.deposits} onRowClick={(r: any) => setSel(r.id)} empty="No containers out." columns={[
          { key: "number", header: "Slip" },
          { key: "customer_name", header: "Customer" },
          { key: "type_name", header: "Type" },
          { key: "out", header: "Out", render: (r: any) => `${r.quantity - r.returned} of ${r.quantity}` },
          { key: "paid", header: "Deposit", render: (r: any) => peso((r.quantity - r.returned) * r.per_container) },
          { key: "created_at", header: "Date", render: (r: any) => manilaTime(r.created_at) },
        ]} />
      ) : (
        <Table rows={d?.holders} empty="No one holds containers now." columns={[
          { key: "customer_name", header: "Customer" },
          { key: "contact_number", header: "Mobile" },
          { key: "type_name", header: "Type" },
          { key: "holding", header: "Holding" },
          { key: "deposit_held", header: "Deposit held", render: (r: any) => peso(r.deposit_held) },
        ]} />
      )}

      <Modal open={issuing} title="New deposit slip" onClose={() => setIssuing(false)} footer={<Button onClick={issue} disabled={!form.name.trim()}>Save and print slip</Button>}>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Customer"><Input autoFocus value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          <Field label="Mobile number"><Input inputMode="tel" value={form.contact} onChange={(e) => setForm({ ...form, contact: e.target.value })} /></Field>
          <Field label="Container"><Select value={form.typeId || types.data?.[0]?.id} onChange={(e) => setForm({ ...form, typeId: e.target.value })}>{types.data?.filter((t) => t.active).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select></Field>
          <Field label="How many"><Input inputMode="numeric" value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} /></Field>
          <Field label="Paid by"><Select value={form.method} onChange={(e) => setForm({ ...form, method: e.target.value })}>{METHODS.map((m) => <option key={m} value={m}>{m.replace(/_/g, " ")}</option>)}</Select></Field>
        </div>
        <p className="text-right font-semibold tabular-nums">Deposit {peso(perEach * (Number(form.quantity) || 0))}</p>
        <ErrorText>{error}</ErrorText>
      </Modal>

      <Modal open={!!sel} title={x ? `${x.number} · ${x.customer_name}` : "Deposit slip"} onClose={() => setSel(null)} footer={x && <Button variant="secondary" onClick={() => window.open(`/deposits/${x.id}/slip`, "_blank")}>Print slip</Button>}>
        {!x ? <Skeleton className="h-32" /> : (
          <>
            <div className="flex items-center justify-between"><span>{x.type_name} × {x.quantity}</span><Badge tone={x.status === "out" ? "warn" : "good"}>{x.status === "out" ? `${x.quantity - x.returned} out` : "All returned"}</Badge></div>
            <div className="text-sm tabular-nums">Deposit paid {peso(x.paid)} · refunded {peso(x.refunded)}</div>
            {x.status === "out" && (
              <div className="space-y-2 rounded-xl border border-stone-200 p-3">
                <b className="text-sm">Containers returned</b>
                <div className="grid grid-cols-2 gap-2">
                  <Field label="How many"><Input inputMode="numeric" value={ret.quantity} onChange={(e) => setRet({ ...ret, quantity: e.target.value })} /></Field>
                  <Field label="Less for damage (₱)" hint="Leave empty if in good condition"><Input inputMode="decimal" value={ret.deduction} onChange={(e) => setRet({ ...ret, deduction: e.target.value })} /></Field>
                  <Field label="Refund by"><Select value={ret.method} onChange={(e) => setRet({ ...ret, method: e.target.value })}>{METHODS.map((m) => <option key={m} value={m}>{m.replace(/_/g, " ")}</option>)}</Select></Field>
                  <Field label="Note"><Input value={ret.note} onChange={(e) => setRet({ ...ret, note: e.target.value })} /></Field>
                </div>
                <p className="text-sm tabular-nums">Refund {peso(Math.max(0, x.per_container * (Number(ret.quantity) || 0) - (toCentavos(ret.deduction) ?? 0)))}</p>
                <Button onClick={doReturn}>Record return and refund</Button>
              </div>
            )}
            {x.returns.length > 0 && <ul className="text-sm">{x.returns.map((r: any, i: number) => <li key={i}>{manilaTime(r.created_at)} · {r.quantity} returned · refund {peso(r.refund)}{r.deduction ? ` (less ${peso(r.deduction)})` : ""}{r.note ? ` · ${r.note}` : ""}</li>)}</ul>}
            <ErrorText>{error}</ErrorText>
          </>
        )}
      </Modal>

      <Modal open={!!typeForm} title={typeForm?.id ? "Edit container type" : "Add container type"} onClose={() => setTypeForm(null)} footer={<Button onClick={saveType}>Save</Button>}>
        {typeForm && (
          <div className="grid grid-cols-2 gap-3">
            <Field label="Name"><Input value={typeForm.name} placeholder="5-gal round" onChange={(e) => setTypeForm({ ...typeForm, name: e.target.value })} /></Field>
            <Field label="Deposit each (₱)"><Input inputMode="decimal" value={typeForm.deposit} onChange={(e) => setTypeForm({ ...typeForm, deposit: e.target.value })} /></Field>
          </div>
        )}
      </Modal>
    </div>
  );
}

export default function Page() {
  return <Suspense><Deposits /></Suspense>;
}

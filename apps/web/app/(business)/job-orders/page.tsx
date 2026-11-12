/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import { JOB_STATUS_LABEL, type JobStatus } from "@precodes/core";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { api, qs, useApi } from "@/lib/api";
import { manilaTime, peso, toCentavos } from "@/lib/format";
import { useBranchRequired, useMe } from "@/components/me";
import { Badge, Button, Card, ErrorText, Field, Input, Modal, PageHeader, Select, Skeleton, useToast } from "@/components/ui";

const TABS: { id: string; label: string }[] = [
  { id: "open", label: "Open" },
  { id: "ready", label: "Ready" },
  { id: "claimed", label: "Claimed" },
  { id: "cancelled", label: "Cancelled" },
];
const TONE: Record<string, "neutral" | "good" | "warn" | "bad"> = { received: "neutral", in_progress: "warn", ready: "good", claimed: "neutral", cancelled: "bad" };
const NEXT: Record<string, { to: JobStatus; label: string }[]> = {
  received: [{ to: "in_progress", label: "Start work" }, { to: "ready", label: "Mark ready" }],
  in_progress: [{ to: "ready", label: "Mark ready" }],
  ready: [],
};

interface Line { productId: string; name: string; quantity: string; unitPrice: number }

/**
 * Job orders for laundry, repair, printing and tailoring: take the item,
 * print a claim stub with a QR, mark it ready, and release it at the POS.
 */
function JobOrders() {
  const { branchId, prompt } = useBranchRequired();
  const { profile } = useMe();
  const isFreelance = profile.archetype === "freelance";
  const tabs: { id: string; label: string }[] = [
    { id: "open", label: "Open" },
    { id: "ready", label: isFreelance ? "For turnover" : "Ready" },
    { id: "claimed", label: profile.terms.jobDoneTabLabel },
    { id: "cancelled", label: "Cancelled" },
  ];
  const router = useRouter();
  const params = useSearchParams();
  const toast = useToast();
  const [tab, setTab] = useState("open");
  const [q, setQ] = useState("");
  const list = useApi<any>(branchId ? `/job-orders${qs({ branchId, status: tab, q: q || undefined })}` : null);
  const [sel, setSel] = useState<string | null>(params.get("open"));
  const one = useApi<any>(sel ? `/job-orders/${sel}` : null);
  const [creating, setCreating] = useState(false);
  const products = useApi<any>(creating ? "/products?limit=500" : null);
  const [form, setForm] = useState({ name: "", contact: "", description: "", promised: "", deposit: "", method: isFreelance ? "bank_transfer" : "cash", lines: [] as Line[] });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const openParam = params.get("open");
  useEffect(() => { if (openParam) setSel(openParam); }, [openParam]);

  const total = form.lines.reduce((s, l) => s + Math.round(l.unitPrice * (Number(l.quantity) || 0)), 0);
  const addLine = (id: string) => {
    const p = (products.data?.items ?? []).find((x: any) => x.id === id);
    if (p) setForm({ ...form, lines: [...form.lines, { productId: p.id, name: p.name, quantity: "1", unitPrice: p.selling_price }] });
  };
  const create = async () => {
    setError(null);
    if (!form.name.trim()) return setError("Type the customer's name");
    if (!form.lines.length) return setError("Add at least one service or item");
    setBusy(true);
    try {
      const j = await api("/job-orders", {
        body: {
          branchId,
          customerName: form.name.trim(),
          contactNumber: form.contact.trim() || undefined,
          description: form.description.trim() || undefined,
          promisedAt: form.promised ? new Date(`${form.promised}:00+08:00`).toISOString() : undefined,
          items: form.lines.map((l) => ({ productId: l.productId, name: l.name, quantity: Number(l.quantity), unitPrice: l.unitPrice })),
          deposit: toCentavos(form.deposit) || undefined,
          depositMethod: toCentavos(form.deposit) ? form.method : undefined,
        },
      });
      toast(isFreelance ? `${j.number} project created.` : `${j.number} saved. Print the claim stub.`);
      setCreating(false);
      setForm({ name: "", contact: "", description: "", promised: "", deposit: "", method: isFreelance ? "bank_transfer" : "cash", lines: [] });
      list.reload();
      if (!isFreelance) window.open(`/job-orders/${j.id}/stub`, "_blank");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const move = async (to: JobStatus) => {
    try {
      const r = await api(`/job-orders/${sel}/status`, { body: { status: to } });
      toast(JOB_STATUS_LABEL[to]);
      list.reload();
      one.reload();
      if (r.readyMessage) await sendMessage(r.readyMessage, one.data?.contact_number);
    } catch (e) {
      toast((e as Error).message, true);
    }
  };
  const sendMessage = async (text: string, phone?: string | null) => {
    if (navigator.share) return navigator.share({ text }).catch(() => undefined);
    await navigator.clipboard?.writeText(text);
    if (phone) window.open(`sms:${phone.replace(/[^\d+]/g, "")}?body=${encodeURIComponent(text)}`);
    toast("Message copied. Paste it in a text or Viber message.");
  };

  if (prompt) return prompt;
  const d = list.data;
  const j = one.data;
  return (
    <div className="space-y-4">
      <PageHeader title={profile.nav.jobOrders} description={isFreelance ? "Track active client projects, milestones, down payments, and remaining balances." : "Laundry, repairs, printing and service tickets. Each job gets a claim stub with a QR."} actions={<Button onClick={() => { setCreating(true); setError(null); }}>{profile.terms.jobNewLabel}</Button>} />
      <div className="flex flex-wrap items-center gap-2">
        {tabs.map((t) => (
          <button key={t.id} onClick={() => setTab(t.id)} className={`rounded-full px-3 py-1.5 text-sm ${tab === t.id ? "bg-navy text-white" : "border border-stone-300"}`}>
            {t.label}
            {t.id === "open" && d?.counts && ` (${(d.counts.received ?? 0) + (d.counts.in_progress ?? 0) + (d.counts.ready ?? 0)})`}
            {t.id === "ready" && d?.counts?.ready ? ` (${d.counts.ready})` : ""}
          </button>
        ))}
        <Input className="w-full md:ml-auto md:w-72" placeholder="Number, name or phone" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {!d ? (
        <Skeleton className="h-40" />
      ) : d.jobs.length === 0 ? (
        <Card><p className="text-sm text-stone-600">No {profile.nav.jobOrders.toLowerCase()} here. Tap {profile.terms.jobNewLabel} to create one.</p></Card>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {d.jobs.map((x: any) => (
            <li key={x.id}>
              <button onClick={() => setSel(x.id)} className="w-full rounded-2xl border border-stone-200 bg-white p-4 text-left hover:border-navy">
                <div className="flex items-center justify-between"><b className="tabular-nums">{x.number}</b><Badge tone={TONE[x.status]}>{x.status_label}</Badge></div>
                <div className="mt-1">{x.customer_name}</div>
                <div className="text-sm text-stone-500">{x.description || x.items.map((i: any) => i.name).join(", ")}</div>
                <div className="mt-2 flex justify-between text-sm"><span>{x.promised_at ? `Due ${manilaTime(x.promised_at)}` : ""}</span><span className="tabular-nums">{x.balance ? `Balance ${peso(x.balance)}` : "Paid"}</span></div>
              </button>
            </li>
          ))}
        </ul>
      )}

      <Modal open={creating} title={profile.terms.jobNewLabel} onClose={() => setCreating(false)} footer={<Button disabled={busy} onClick={create}>{busy ? "Saving…" : isFreelance ? "Save project" : "Save and print stub"}</Button>}>
        <div className="grid grid-cols-2 gap-3">
          <Field label={profile.terms.customerSingular}><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoFocus /></Field>
          <Field label="Mobile number" hint={isFreelance ? "For turnover updates" : "For the ready message"}><Input inputMode="tel" value={form.contact} onChange={(e) => setForm({ ...form, contact: e.target.value })} /></Field>
        </div>
        <Field label={profile.terms.jobDescriptionLabel}><Input placeholder={profile.terms.jobDescriptionPlaceholder} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
        <Field label="Services and items">
          <Select value="" onChange={(e) => addLine(e.target.value)}>
            <option value="">Add a service or item…</option>
            {(products.data?.items ?? []).map((p: any) => <option key={p.id} value={p.id}>{p.name} · {peso(p.selling_price)}{p.unit ? `/${p.unit}` : ""}</option>)}
          </Select>
        </Field>
        {form.lines.map((l, i) => (
          <div key={i} className="flex items-center gap-2">
            <span className="flex-1 text-sm">{l.name}</span>
            <Input className="w-20" inputMode="decimal" value={l.quantity} onChange={(e) => setForm({ ...form, lines: form.lines.map((x, k) => (k === i ? { ...x, quantity: e.target.value } : x)) })} aria-label="Quantity" />
            <span className="w-20 text-right text-sm tabular-nums">{peso(Math.round(l.unitPrice * (Number(l.quantity) || 0)))}</span>
            <button onClick={() => setForm({ ...form, lines: form.lines.filter((_, k) => k !== i) })} aria-label="Remove">✕</button>
          </div>
        ))}
        <p className="text-right font-semibold tabular-nums">Total {peso(total)}</p>
        <div className="grid grid-cols-2 gap-3">
          <Field label={isFreelance ? "Target turnover" : "Ready by"}><Input type="datetime-local" value={form.promised} onChange={(e) => setForm({ ...form, promised: e.target.value })} /></Field>
          <Field label={isFreelance ? "Down payment received (₱)" : "Deposit now (₱)"}><Input inputMode="decimal" value={form.deposit} onChange={(e) => setForm({ ...form, deposit: e.target.value })} /></Field>
        </div>
        {toCentavos(form.deposit) ? (
          <Field label="Deposit paid by">
            <Select value={form.method} onChange={(e) => setForm({ ...form, method: e.target.value })}>
              {["cash", "gcash", "maya", "bank_transfer", "debit_card", "credit_card"].map((m) => <option key={m} value={m}>{m.replace(/_/g, " ")}</option>)}
            </Select>
          </Field>
        ) : null}
        <ErrorText>{error}</ErrorText>
      </Modal>

      <Modal open={!!sel} title={j ? `${j.number} · ${j.customer_name}` : (isFreelance ? "Project" : "Job order")} onClose={() => { setSel(null); router.replace("/job-orders"); }}
        footer={j && (
          <>
            <Button variant="secondary" onClick={() => window.open(`/job-orders/${j.id}/stub`, "_blank")}>{isFreelance ? "Print summary" : "Print stub"}</Button>
            {j.status === "ready" && <Button variant="secondary" onClick={() => sendMessage(j.readyMessage, j.contact_number)}>{isFreelance ? "Send turnover link" : "Send ready message"}</Button>}
            {["received", "in_progress", "ready"].includes(j.status) && <Button onClick={() => router.push(`/pos?job=${j.id}`)}>{isFreelance ? "Bill remaining balance" : "Charge and release"}</Button>}
          </>
        )}>
        {!j ? <Skeleton className="h-40" /> : (
          <>
            <div className="flex items-center justify-between"><Badge tone={TONE[j.status]}>{j.status_label}</Badge><span className="text-sm text-stone-500">{j.contact_number}</span></div>
            {j.description && <p>{j.description}</p>}
            <ul className="text-sm">{j.items.map((i: any, k: number) => <li key={k} className="flex justify-between"><span>{i.name} × {i.quantity}</span><span className="tabular-nums">{peso(Math.round(i.unitPrice * i.quantity))}</span></li>)}</ul>
            <div className="text-sm tabular-nums"><div className="flex justify-between"><span>Total</span><span>{peso(j.total)}</span></div><div className="flex justify-between"><span>Deposit</span><span>{peso(j.deposit_paid)}</span></div><div className="flex justify-between font-semibold"><span>Balance</span><span>{peso(j.balance)}</span></div></div>
            <div className="flex flex-wrap gap-2">
              {(NEXT[j.status] ?? []).map((n) => <Button key={n.to} variant="secondary" onClick={() => move(n.to)}>{n.label}</Button>)}
              {["received", "in_progress", "ready"].includes(j.status) && <Button variant="ghost" onClick={() => { if (confirm("Cancel this job order?")) void move("cancelled"); }}>Cancel job</Button>}
            </div>
            <ol className="border-l border-stone-200 pl-3 text-sm">{j.events.map((e: any, k: number) => <li key={k} className="mb-1"><b>{JOB_STATUS_LABEL[e.status as JobStatus]}</b> · {manilaTime(e.created_at)}{e.by_user ? ` · ${e.by_user}` : ""}{e.note ? ` · ${e.note}` : ""}</li>)}</ol>
          </>
        )}
      </Modal>
    </div>
  );
}

export default function Page() {
  return <Suspense><JobOrders /></Suspense>;
}

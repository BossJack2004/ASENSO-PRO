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
import { useMe } from "@/components/me";
import { Badge, Button, Card, ErrorText, Field, Input, Modal, PageHeader, Select, Skeleton, Table, useToast } from "@/components/ui";
import { Kpi, SERIES } from "@/components/charts";

/**
 * The palista: who owes what. Utang comes from sales paid with "Palista";
 * payments, limits and reminders are handled here.
 */
export default function PalistaPage() {
  const { me, branchId, profile } = useMe();
  const isFreelance = profile.archetype === "freelance";
  const toast = useToast();
  const list = useApi<any>("/palista");
  const [sel, setSel] = useState<string | null>(null);
  const one = useApi<any>(sel ? `/palista/${sel}` : null);
  const [filter, setFilter] = useState<"owes" | "overdue" | "all">("owes");
  const [pay, setPay] = useState({ amount: "", method: isFreelance ? "bank_transfer" : "cash" });
  const [terms, setTerms] = useState({ limit: "", due: "" });
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");

  const open = (r: any) => {
    setError(null);
    setSel(r.id);
    setPay({ amount: "", method: "cash" });
    setTerms({ limit: r.credit_limit != null ? String(r.credit_limit / 100) : "", due: r.credit_due_days != null ? String(r.credit_due_days) : "" });
  };
  const reload = () => { list.reload(); one.reload(); };
  const record = async () => {
    setError(null);
    const amount = toCentavos(pay.amount);
    if (!amount) return setError("Type the amount paid");
    try {
      const r = await api<{ balance: number }>(`/palista/${sel}/payments`, { body: { amount, method: pay.method, branchId } });
      toast(`Payment recorded. ${r.balance ? `Still owes ${peso(r.balance)}.` : "Fully paid."}`);
      setPay({ amount: "", method: "cash" });
      reload();
    } catch (e) { setError((e as Error).message); }
  };
  const saveTerms = async () => {
    try {
      await api(`/palista/${sel}/terms`, { method: "PUT", body: { limit: terms.limit ? toCentavos(terms.limit) : null, dueDays: terms.due ? Number(terms.due) : null } });
      toast("Limit and due days saved");
      reload();
    } catch (e) { setError((e as Error).message); }
  };
  const remind = async () => {
    const r = await api<{ message: string; emailed: boolean }>(`/palista/${sel}/remind`, { body: {} });
    const c = one.data;
    if (navigator.share) await navigator.share({ text: r.message }).catch(() => undefined);
    else { await navigator.clipboard?.writeText(r.message); }
    toast(r.emailed ? "Emailed, and the message is ready to send by text or Viber." : "Message copied. Paste it in a text or Viber message.");
    if (c?.contact_number && !navigator.share) window.open(`sms:${c.contact_number.replace(/[^\d+]/g, "")}?body=${encodeURIComponent(r.message)}`);
  };

  const d = list.data;
  const rows = (d?.customers ?? []).filter((r: any) => (filter === "all" ? true : filter === "overdue" ? r.overdue || r.over_limit : r.credit_balance > 0)).filter((r: any) => !q || r.name.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="space-y-5">
      <PageHeader title={profile.nav.credit} description={isFreelance ? "Open client receivables, net payment terms, follow-up reminders, and recorded payments." : `${profile.terms.creditKindLabel} balances of your ${profile.terms.customerPlural.toLowerCase()}. Record payments, credit limits, and reminders here.`} />
      {!d ? <Skeleton className="h-28 rounded-2xl" /> : (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
          <Kpi label="Total owed to you" accent={SERIES.expenses} value={d.total} />
          <Kpi label={`${profile.terms.customerPlural} with balance`} value={d.customers.filter((r: any) => r.credit_balance > 0).length} format={(n) => String(n)} />
          <Kpi label="Overdue or over limit" value={d.customers.filter((r: any) => r.overdue || r.over_limit).length} format={(n) => String(n)} goodWhenUp={false} />
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {([["owes", "With balance"], ["overdue", "Overdue or over limit"], ["all", "All accounts"]] as const).map(([k, l]) => <button key={k} onClick={() => setFilter(k)} className={`min-h-10 rounded-full px-4 text-sm font-semibold ${filter === k ? "bg-navy text-white" : "bg-white ring-1 ring-line"}`}>{l}</button>)}
        <Input className="ml-auto max-w-xs" placeholder="Search name" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <Card>
        <Table rows={rows} onRowClick={open} empty="Nobody owes you right now." columns={[
          { key: "name", header: profile.terms.customerSingular, render: (r) => <><div className="font-medium">{r.name}</div><div className="text-xs text-slate-500">{r.contact_number}</div></> },
          { key: "credit_balance", header: "Owes", align: "right", render: (r) => <b className="tabular-nums">{peso(r.credit_balance)}</b> },
          { key: "credit_limit", header: "Limit", align: "right", render: (r) => (r.credit_limit != null ? peso(r.credit_limit) : "None") },
          { key: "days_unpaid", header: "Oldest unpaid", render: (r) => r.credit_balance > 0 ? <>{r.days_unpaid} day{r.days_unpaid === 1 ? "" : "s"} {r.overdue && <Badge tone="bad">overdue</Badge>} {r.over_limit && <Badge tone="warn">over limit</Badge>}</> : "–" },
          { key: "last_payment_at", header: "Last payment", render: (r) => manilaTime(r.last_payment_at) },
        ]} />
      </Card>
      <Modal open={!!sel} title={one.data?.name ?? ""} onClose={() => setSel(null)}>
        {!one.data ? <Skeleton className="h-40" /> : (
          <>
            <div className="rounded-2xl bg-navy p-4 text-white"><p className="text-sm text-white/70">Owes you</p><p className="text-3xl font-bold tabular-nums">{peso(one.data.credit_balance)}</p></div>
            <div className="grid grid-cols-[1fr_1fr_auto] items-end gap-2">
              <Field label="Payment (₱)"><Input inputMode="decimal" value={pay.amount} onChange={(e) => setPay({ ...pay, amount: e.target.value })} /></Field>
              <Field label="Paid by"><Select value={pay.method} onChange={(e) => setPay({ ...pay, method: e.target.value })}>{["cash", "gcash", "maya", "bank_transfer", "other"].map((m) => <option key={m} value={m}>{label(m)}</option>)}</Select></Field>
              <Button onClick={record}>Record</Button>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" onClick={() => setPay({ ...pay, amount: String(one.data.credit_balance / 100) })}>Paid in full</Button>
              <Button variant="secondary" onClick={remind} disabled={one.data.credit_balance <= 0}>Send reminder</Button>
            </div>
            {me && (
              <div className="grid grid-cols-[1fr_1fr_auto] items-end gap-2 border-t border-line pt-3">
                <Field label="Limit (₱)" hint="Blank: no limit"><Input inputMode="decimal" value={terms.limit} onChange={(e) => setTerms({ ...terms, limit: e.target.value })} /></Field>
                <Field label="Pay within (days)"><Input inputMode="numeric" value={terms.due} onChange={(e) => setTerms({ ...terms, due: e.target.value })} /></Field>
                <Button variant="secondary" onClick={saveTerms}>Save</Button>
              </div>
            )}
            <ErrorText>{error}</ErrorText>
            <Table rows={one.data.entries} empty="No entries yet" columns={[
              { key: "created_at", header: "When", render: (r) => manilaTime(r.created_at) },
              { key: "kind", header: "", render: (r) => r.kind === "charge" ? `${profile.terms.creditKindLabel}${r.doc_number ? `, ${r.doc_number}` : ""}` : r.kind === "payment" ? `Paid, ${label(r.method)}` : `Correction: ${r.note}` },
              { key: "amount", header: "Amount", align: "right", render: (r) => <span className={`tabular-nums ${r.kind === "charge" ? "" : "text-green-700"}`}>{r.kind === "charge" ? "+" : "−"}{peso(Math.abs(r.amount))}</span> },
            ]} />
          </>
        )}
      </Modal>
    </div>
  );
}

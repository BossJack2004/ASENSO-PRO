/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import { useMemo, useState } from "react";
import { api, useApi, qs } from "@/lib/api";
import { label, manilaToday, peso, toCentavos } from "@/lib/format";
import { useBranchRequired } from "@/components/me";
import { Button, Card, ErrorText, Field, Input, Modal, PageHeader, Select, Table, useToast } from "@/components/ui";
import { Donut, Kpi, SERIES, TimeChart } from "@/components/charts";
import { CpallyStrip } from "@/components/cpally";

/** The usual ones first; owners can type any other. */
const COMMON = ["Supplies", "Ingredients", "Rent", "Electricity", "Water", "Internet and load", "Salaries and wages", "Gas and transport", "Repairs", "Packaging", "Marketing", "Permits and fees"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const blank = () => ({ category: "", amount: "", expenseDate: manilaToday(), paymentMethod: "cash", description: "", supplierName: "", supplierTin: "", vat: false });

/** Expense tracker: this month at a glance, by day and by category, and the list. */
export default function ExpensesPage() {
  const { branchId, prompt } = useBranchRequired();
  const toast = useToast();
  const list = useApi<any[]>(`/expenses${qs({ branchId })}`);
  const [month, setMonth] = useState(manilaToday().slice(0, 7));
  const [cat, setCat] = useState<string | null>(null);
  const [open, setOpen] = useState<any | null>(null);
  const [f, setF] = useState(blank());
  const [error, setError] = useState<string | null>(null);

  const prevMonth = useMemo(() => {
    const [y, m] = month.split("-").map(Number);
    return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
  }, [month]);

  const view = useMemo(() => {
    const rows = list.data ?? [];
    const inMonth = rows.filter((r) => r.expense_date.startsWith(month));
    const total = inMonth.reduce((s, r) => s + r.amount, 0);
    const prev = rows.filter((r) => r.expense_date.startsWith(prevMonth)).reduce((s, r) => s + r.amount, 0);
    const byCat = new Map<string, number>();
    for (const r of inMonth) byCat.set(r.category, (byCat.get(r.category) ?? 0) + r.amount);
    const [y, m] = month.split("-").map(Number);
    const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const last = month === manilaToday().slice(0, 7) ? Number(manilaToday().slice(8)) : days;
    const daily = Array.from({ length: last }, (_, i) => inMonth.filter((r) => Number(r.expense_date.slice(8)) === i + 1).reduce((s, r) => s + r.amount, 0));
    const vat = inMonth.reduce((s, r) => s + (r.input_vat ?? 0), 0);
    return { inMonth, total, prev, byCat: [...byCat.entries()].sort((a, b) => b[1] - a[1]), daily, last, vat };
  }, [list.data, month, prevMonth]);

  const rows = cat ? view.inMonth.filter((r) => r.category === cat) : view.inMonth;
  const used = useMemo(() => [...new Set([...(list.data ?? []).map((r) => r.category), ...COMMON])].slice(0, 16), [list.data]);

  const start = (row?: any) => {
    setError(null);
    setOpen(row ?? {});
    setF(row ? { category: row.category, amount: (row.amount / 100).toFixed(2), expenseDate: row.expense_date, paymentMethod: row.payment_method, description: row.description ?? "", supplierName: row.supplier_name ?? "", supplierTin: row.supplier_tin ?? "", vat: (row.input_vat ?? 0) > 0 } : blank());
  };
  const amount = toCentavos(f.amount);
  // A VAT receipt shows 12% VAT inside the total: VAT = total × 12/112.
  const inputVat = f.vat && amount ? Math.round((amount * 12) / 112) : 0;

  const save = async () => {
    if (!f.category || !amount) return setError("Category and amount are required");
    try {
      if (open?.id) await api(`/expenses/${open.id}`, { method: "PATCH", body: { amount, category: f.category, description: f.description } });
      else await api("/expenses", { body: { category: f.category, amount, expenseDate: f.expenseDate, paymentMethod: f.paymentMethod, description: f.description || undefined, branchId, inputVat, supplierName: f.supplierName || undefined, supplierTin: f.supplierTin || undefined } });
      setOpen(null);
      toast("Expense saved");
      list.reload();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const voidIt = async () => {
    await api(`/expenses/${open.id}`, { method: "PATCH", body: { void: true } });
    toast("Expense voided. The change is in the audit log.");
    setOpen(null);
    list.reload();
  };

  const [yy, mm] = month.split("-").map(Number);
  return (
    <div className="space-y-5">
      <PageHeader title="Expenses" description="What you spend, by day and by kind. Every edit and void is kept in the audit log." actions={branchId ? <Button onClick={() => start()}>Add expense</Button> : undefined} />
      <CpallyStrip page="expenses" />
      {prompt}
      <div className="flex items-center gap-2">
        <Button variant="secondary" aria-label="Previous month" onClick={() => setMonth(prevMonth)}>‹</Button>
        <span className="min-w-28 text-center font-semibold text-navy">{MONTHS[mm - 1]} {yy}</span>
        <Button variant="secondary" aria-label="Next month" disabled={month >= manilaToday().slice(0, 7)} onClick={() => setMonth(mm === 12 ? `${yy + 1}-01` : `${yy}-${String(mm + 1).padStart(2, "0")}`)}>›</Button>
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Spent this month" accent={SERIES.expenses} value={view.total} previous={view.prev} goodWhenUp={false} />
        <Kpi label="Per day" value={Math.round(view.total / Math.max(1, view.last))} />
        <Kpi label="Biggest" value={view.byCat[0]?.[1] ?? 0} note={<span>{view.byCat[0]?.[0] ?? "none yet"}</span>} />
        <Kpi label="Input VAT" value={view.vat} note={<span>from VAT receipts</span>} />
      </div>
      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <Card title="By day">
          <TimeChart ariaLabel="Expenses by day" labels={view.daily.map((_, i) => `${MONTHS[mm - 1]} ${i + 1}`)} series={[{ key: "e", label: "Expenses", color: SERIES.expenses, values: view.daily, area: true }]} height={200} />
        </Card>
        <Card title="By kind">
          <Donut rows={view.byCat.map(([label, value]) => ({ label, value }))} centerLabel="Spent" />
        </Card>
      </div>
      <Card title={cat ? `${cat}` : "All expenses"} actions={cat ? <Button variant="ghost" onClick={() => setCat(null)}>Show all</Button> : undefined}>
        <div className="-mx-1 mb-3 flex gap-2 overflow-x-auto px-1 pb-1">
          {view.byCat.map(([c, v]) => (
            <button key={c} onClick={() => setCat(cat === c ? null : c)} className={`min-h-9 shrink-0 rounded-full px-3 text-sm ${cat === c ? "bg-navy text-white" : "bg-page text-slate-700"}`}>{c} <span className="tabular-nums opacity-70">{peso(v)}</span></button>
          ))}
        </div>
        <Table rows={rows} onRowClick={start} empty="No expenses this month. Add the first one." columns={[{ key: "expense_date", header: "Date" }, { key: "category", header: "Kind" }, { key: "description", header: "What", render: (r) => r.description ?? r.supplier_name ?? "" }, { key: "payment_method", header: "Paid by", render: (r) => label(r.payment_method) }, { key: "amount", header: "Amount", align: "right", render: (r) => peso(r.amount) }]} />
      </Card>
      <Modal open={!!open} title={open?.id ? "Edit expense" : "Add expense"} onClose={() => setOpen(null)} footer={<>{open?.id && <Button variant="ghost" onClick={voidIt}>Void</Button>}<Button onClick={save}>Save</Button></>}>
        <Field label="Amount (₱)"><Input inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} autoFocus className="text-lg font-semibold" /></Field>
        <div>
          <p className="mb-1 text-sm font-medium text-stone-700">Kind</p>
          <div className="mb-2 flex flex-wrap gap-1.5">{used.map((c) => <button key={c} type="button" onClick={() => setF({ ...f, category: c })} className={`min-h-9 rounded-full px-3 text-sm ${f.category === c ? "bg-navy text-white" : "bg-page text-slate-700"}`}>{c}</button>)}</div>
          <Input value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} placeholder="Or type another" aria-label="Kind" />
        </div>
        {!open?.id && (
          <div className="grid grid-cols-2 gap-3">
            <Field label="Date"><Input type="date" value={f.expenseDate} onChange={(e) => setF({ ...f, expenseDate: e.target.value })} /></Field>
            <Field label="Paid by"><Select value={f.paymentMethod} onChange={(e) => setF({ ...f, paymentMethod: e.target.value })}>{["cash", "gcash", "maya", "bank_transfer", "debit_card", "credit_card", "other"].map((m) => <option key={m} value={m}>{label(m)}</option>)}</Select></Field>
          </div>
        )}
        <Field label="What for (optional)"><Input value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
        {!open?.id && (
          <div className="space-y-3 rounded-2xl bg-page p-3">
            <label className="flex min-h-10 items-center gap-3 text-sm"><input type="checkbox" className="size-5" checked={f.vat} onChange={(e) => setF({ ...f, vat: e.target.checked })} /> The receipt shows VAT</label>
            {f.vat && (
              <>
                <p className="text-xs text-slate-600">Input VAT {peso(inputVat)}. It lowers the VAT you pay if your business is VAT-registered.</p>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Supplier"><Input value={f.supplierName} onChange={(e) => setF({ ...f, supplierName: e.target.value })} /></Field>
                  <Field label="Supplier TIN"><Input value={f.supplierTin} onChange={(e) => setF({ ...f, supplierTin: e.target.value })} inputMode="numeric" /></Field>
                </div>
              </>
            )}
          </div>
        )}
        <ErrorText>{error}</ErrorText>
      </Modal>
    </div>
  );
}

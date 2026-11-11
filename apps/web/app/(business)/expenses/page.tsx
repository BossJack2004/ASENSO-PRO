"use client";

import { useState } from "react";
import { api, useApi, qs } from "@/lib/api";
import { label, manilaToday, peso, toCentavos } from "@/lib/format";
import { useBranchRequired } from "@/components/me";
import { Button, Card, ErrorText, Field, Input, Modal, PageHeader, Select, Table, useToast } from "@/components/ui";

export default function ExpensesPage() {
  const { branchId, prompt } = useBranchRequired();
  const toast = useToast();
  const list = useApi<any[]>(`/expenses${qs({ branchId })}`);
  const [open, setOpen] = useState<any | null>(null);
  const [f, setF] = useState({ category: "", amount: "", expenseDate: manilaToday(), paymentMethod: "cash", description: "" });
  const [error, setError] = useState<string | null>(null);

  const start = (row?: any) => {
    setError(null);
    setOpen(row ?? {});
    setF(row ? { category: row.category, amount: (row.amount / 100).toFixed(2), expenseDate: row.expense_date, paymentMethod: row.payment_method, description: row.description ?? "" } : { category: "", amount: "", expenseDate: manilaToday(), paymentMethod: "cash", description: "" });
  };

  const save = async () => {
    const amount = toCentavos(f.amount);
    if (!f.category || !amount) return setError("Category and amount are required");
    try {
      if (open?.id) await api(`/expenses/${open.id}`, { method: "PATCH", body: { amount, category: f.category, description: f.description } });
      else await api("/expenses", { body: { ...f, amount, branchId } });
      setOpen(null);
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

  return (
    <div className="space-y-6">
      <PageHeader title="Expenses" description="Every edit and void is recorded in the audit log with the before and after values." actions={branchId ? <Button onClick={() => start()}>Add expense</Button> : undefined} />
      {prompt}
      <Card>
        <Table rows={list.data} onRowClick={start} columns={[{ key: "expense_date", header: "Date" }, { key: "category", header: "Category" }, { key: "description", header: "Description" }, { key: "payment_method", header: "Paid by", render: (r) => label(r.payment_method) }, { key: "amount", header: "Amount", align: "right", render: (r) => peso(r.amount) }]} />
      </Card>
      <Modal open={!!open} title={open?.id ? "Edit expense" : "Add expense"} onClose={() => setOpen(null)} footer={<>{open?.id && <Button variant="ghost" onClick={voidIt}>Void</Button>}<Button onClick={save}>Save</Button></>}>
        <Field label="Category"><Input value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} placeholder="supplies, utilities, rent, salaries" /></Field>
        <Field label="Amount (₱)"><Input inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></Field>
        {!open?.id && <Field label="Date"><Input type="date" value={f.expenseDate} onChange={(e) => setF({ ...f, expenseDate: e.target.value })} /></Field>}
        {!open?.id && <Field label="Paid by"><Select value={f.paymentMethod} onChange={(e) => setF({ ...f, paymentMethod: e.target.value })}>{["cash", "gcash", "maya", "bank_transfer", "debit_card", "credit_card", "other"].map((m) => <option key={m} value={m}>{label(m)}</option>)}</Select></Field>}
        <Field label="Description"><Input value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
        <ErrorText>{error}</ErrorText>
      </Modal>
    </div>
  );
}

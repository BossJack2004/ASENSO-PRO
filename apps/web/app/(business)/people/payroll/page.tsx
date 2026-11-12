/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, qs, useApi } from "@/lib/api";
import { manilaToday, peso, toCentavos } from "@/lib/format";
import { currentCutoff, dayLabel, previousCutoff, STATUS_TONE } from "@/lib/people";
import { useMe } from "@/components/me";
import { Badge, Button, Card, ErrorText, Field, Input, Modal, PageHeader, Select, Table, useToast } from "@/components/ui";

/** Payroll runs, cash advances, 13th month pay and the monthly remittance list. */
export default function PayrollPage() {
  const { can } = useMe();
  const router = useRouter();
  const toast = useToast();
  const runs = useApi<any[]>(can("payroll.manage") ? "/payroll/runs" : null);
  const advances = useApi<any[]>(can("payroll.manage") ? "/payroll/cash-advances" : null);
  const people = useApi<any[]>("/people");
  const year = manilaToday().slice(0, 4);
  const [month, setMonth] = useState(manilaToday().slice(0, 7));
  const thirteenth = useApi<any[]>(can("payroll.manage") ? `/payroll/thirteenth-month${qs({ year })}` : null);
  const rem = useApi<any>(can("payroll.manage") ? `/payroll/remittances${qs({ month })}` : null);
  const last = previousCutoff();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ periodStart: last.from, periodEnd: last.to, payDate: manilaToday(), paySchedule: "semi_monthly", skipContributions: false });
  const [caOpen, setCaOpen] = useState(false);
  const [ca, setCa] = useState({ userId: "", amount: "", perPeriod: "", reason: "" });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!can("payroll.manage")) return <p className="rounded-xl bg-amber-50 p-4 text-amber-900">Only the owner, or someone given the Run payroll card, can open payroll.</p>;

  const compute = async () => {
    setError(null);
    setBusy(true);
    try {
      const r = await api<{ id: string }>("/payroll/runs", { body: f });
      router.push(`/people/payroll/${r.id}`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const decide = async (id: string, approve: boolean) => {
    try {
      await api("/payroll/cash-advances", { body: { id, approve } });
      advances.reload();
    } catch (e) {
      toast((e as Error).message, true);
    }
  };
  const give = async () => {
    setError(null);
    try {
      await api("/payroll/cash-advances", { body: { userId: ca.userId, amount: toCentavos(ca.amount), perPeriod: toCentavos(ca.perPeriod) ?? undefined, reason: ca.reason || undefined } });
      setCaOpen(false);
      advances.reload();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const presets = [
    { label: "Last cutoff", ...last },
    { label: "This cutoff", ...currentCutoff() },
  ];
  const pendingCa = (advances.data ?? []).filter((c) => c.status === "pending");
  const remTotals = (rem.data?.people ?? []).reduce((t: any, p: any) => ({ sss: t.sss + p.sss + p.sssEr, ph: t.ph + p.philhealth + p.philhealthEr, pi: t.pi + p.pagibig + p.pagibigEr, tax: t.tax + p.tax }), { sss: 0, ph: 0, pi: 0, tax: 0 });

  return (
    <div className="space-y-6">
      <PageHeader title="Payroll" description="Pay is computed from the time records, approved leave and holidays. Check a draft, then release it so staff see their payslips." actions={<Button onClick={() => (setOpen(true), setError(null))}>Run payroll</Button>} />

      <Card title="Payroll runs">
        <Table
          rows={runs.data}
          onRowClick={(r) => router.push(`/people/payroll/${r.id}`)}
          empty="No payroll yet. Set pay rates under Team, then run payroll for a cutoff."
          columns={[
            { key: "period", header: "Period", render: (r) => <span className="font-medium">{dayLabel(r.period_start, { month: "short", day: "numeric" })} to {dayLabel(r.period_end, { month: "short", day: "numeric", year: "numeric" })}</span> },
            { key: "pay_date", header: "Payday", render: (r) => dayLabel(r.pay_date, { month: "short", day: "numeric" }) },
            { key: "people", header: "People", align: "right", render: (r) => r.people },
            { key: "net", header: "Take-home total", align: "right", render: (r) => peso(r.totals.net) },
            { key: "status", header: "", render: (r) => <Badge tone={STATUS_TONE[r.status]}>{r.status}</Badge> },
          ]}
        />
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        <Card title="Cash advances" actions={<Button variant="secondary" onClick={() => (setCaOpen(true), setError(null))}>Give advance</Button>}>
          {pendingCa.length > 0 && (
            <div className="mb-3 space-y-2">
              {pendingCa.map((c) => (
                <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-amber-50 px-3 py-2 text-sm">
                  <span><b>{c.full_name}</b> asks for {peso(c.amount)}{c.reason ? `: ${c.reason}` : ""} · {peso(c.per_period)} per payday</span>
                  <span className="flex gap-2"><Button variant="ghost" onClick={() => decide(c.id, false)}>Decline</Button><Button onClick={() => decide(c.id, true)}>Approve</Button></span>
                </div>
              ))}
            </div>
          )}
          <Table
            rows={(advances.data ?? []).filter((c) => c.status !== "pending")}
            empty="No cash advances."
            columns={[
              { key: "full_name", header: "Name" },
              { key: "amount", header: "Amount", align: "right", render: (c) => peso(c.amount) },
              { key: "balance", header: "Left to pay", align: "right", render: (c) => peso(c.balance) },
              { key: "status", header: "", render: (c) => <Badge tone={STATUS_TONE[c.status]}>{c.status}</Badge> },
            ]}
          />
        </Card>

        <Card title={`13th month pay ${year}`}>
          <Table
            rows={thirteenth.data}
            empty="Shows once payroll is released this year."
            columns={[
              { key: "full_name", header: "Name" },
              { key: "basic", header: "Basic pay so far", align: "right", render: (r) => peso(r.basic) },
              { key: "thirteenth", header: "13th month", align: "right", render: (r) => <b>{peso(r.thirteenth)}</b> },
            ]}
          />
          <p className="mt-2 text-xs text-stone-500">Due on or before December 24. Computed as total basic pay for the year divided by 12.</p>
        </Card>
      </div>

      <Card title="Government remittances" actions={<Input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="w-40" />}>
        <div className="mb-3 grid grid-cols-2 gap-2 text-sm md:grid-cols-4">
          {[["SSS", remTotals.sss], ["PhilHealth", remTotals.ph], ["Pag-IBIG", remTotals.pi], ["Withholding tax (1601-C)", remTotals.tax]].map(([k, v]) => (
            <div key={k as string} className="rounded-xl bg-stone-50 px-3 py-2"><p className="text-stone-500">{k}</p><p className="text-lg font-semibold tabular-nums">{peso(v as number)}</p></div>
          ))}
        </div>
        <Table
          rows={rem.data?.people}
          empty="No released payroll paid this month."
          columns={[
            { key: "name", header: "Name", render: (p) => <span className="font-medium">{p.name}<span className="block text-xs font-normal text-stone-500">SSS {p.sssNo ?? "missing"} · PH {p.philhealthNo ?? "missing"} · MID {p.pagibigNo ?? "missing"}</span></span> },
            { key: "sss", header: "SSS (EE + ER)", align: "right", render: (p) => `${peso(p.sss)} + ${peso(p.sssEr)}` },
            { key: "ph", header: "PhilHealth", align: "right", render: (p) => `${peso(p.philhealth)} + ${peso(p.philhealthEr)}` },
            { key: "pi", header: "Pag-IBIG", align: "right", render: (p) => `${peso(p.pagibig)} + ${peso(p.pagibigEr)}` },
            { key: "tax", header: "Tax", align: "right", render: (p) => peso(p.tax) },
          ]}
        />
        <p className="mt-2 text-xs text-stone-500">
          Totals include the employee and employer shares. Need help filing? <Link href="/support" className="underline">Ask our tax team</Link>.
        </p>
      </Card>

      <Modal open={open} title="Run payroll" onClose={() => setOpen(false)} footer={<Button onClick={compute} disabled={busy}>{busy ? "Computing…" : "Compute draft"}</Button>}>
        <div className="mb-3 flex gap-2">
          {presets.map((p) => (
            <button key={p.label} onClick={() => setF({ ...f, periodStart: p.from, periodEnd: p.to })} className={`rounded-full px-3 py-1.5 text-sm ring-1 ${f.periodStart === p.from ? "bg-navy text-white ring-navy" : "ring-stone-300"}`}>{p.label}</button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="From"><Input type="date" value={f.periodStart} onChange={(e) => setF({ ...f, periodStart: e.target.value })} /></Field>
          <Field label="To"><Input type="date" value={f.periodEnd} onChange={(e) => setF({ ...f, periodEnd: e.target.value })} /></Field>
          <Field label="Payday"><Input type="date" value={f.payDate} onChange={(e) => setF({ ...f, payDate: e.target.value })} /></Field>
          <Field label="Who"><Select value={f.paySchedule} onChange={(e) => setF({ ...f, paySchedule: e.target.value })}><option value="semi_monthly">Paid twice a month</option><option value="monthly">Paid monthly</option><option value="weekly">Paid weekly</option></Select></Field>
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.skipContributions} onChange={(e) => setF({ ...f, skipContributions: e.target.checked })} /> Skip SSS, PhilHealth and Pag-IBIG this cutoff</label>
        <p className="mt-2 text-xs text-stone-500">Running the same period again replaces the draft, so you can fix attendance first and compute again.</p>
        <ErrorText>{error}</ErrorText>
      </Modal>

      <Modal open={caOpen} title="Give a cash advance" onClose={() => setCaOpen(false)} footer={<Button onClick={give} disabled={!ca.userId || !ca.amount}>Save</Button>}>
        <Field label="Staff member"><Select value={ca.userId} onChange={(e) => setCa({ ...ca, userId: e.target.value })}><option value="">Choose…</option>{(people.data ?? []).map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}</Select></Field>
        <Field label="Amount (₱)"><Input inputMode="decimal" value={ca.amount} onChange={(e) => setCa({ ...ca, amount: e.target.value })} /></Field>
        <Field label="Deduct per payday (₱)"><Input inputMode="decimal" value={ca.perPeriod} onChange={(e) => setCa({ ...ca, perPeriod: e.target.value })} /></Field>
        <Field label="Reason"><Input value={ca.reason} onChange={(e) => setCa({ ...ca, reason: e.target.value })} /></Field>
        <ErrorText>{error}</ErrorText>
      </Modal>
    </div>
  );
}

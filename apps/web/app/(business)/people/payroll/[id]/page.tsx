/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { api, useApi } from "@/lib/api";
import { peso } from "@/lib/format";
import { dayLabel, dur, STATUS_TONE } from "@/lib/people";
import { useMe } from "@/components/me";
import { PayslipView } from "@/components/payslip";
import { Badge, Button, Card, Modal, PageHeader, Skeleton, Stat, Table, useToast } from "@/components/ui";

/** One payroll run: totals, every payslip, release or discard. */
export default function PayrollRunPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const toast = useToast();
  const { businessName } = useMe();
  const run = useApi<any>(`/payroll/runs/${id}`);
  const [slip, setSlip] = useState<any | null>(null);
  const [confirm, setConfirm] = useState(false);

  const release = async () => {
    try {
      await api(`/payroll/runs/${id}/release`, { body: {} });
      setConfirm(false);
      toast("Payroll released. Staff can see their payslips now.");
      run.reload();
    } catch (e) {
      toast((e as Error).message, true);
    }
  };
  const discard = async () => {
    try {
      await api(`/payroll/runs/${id}`, { method: "DELETE" });
      router.push("/people/payroll");
    } catch (e) {
      toast((e as Error).message, true);
    }
  };

  const r = run.data;
  if (!r) return <div className="space-y-4"><PageHeader title="Payroll" /><Skeleton className="h-28" /><Skeleton className="h-64" /></div>;
  const period = `${dayLabel(r.period_start, { month: "short", day: "numeric" })} to ${dayLabel(r.period_end, { month: "short", day: "numeric", year: "numeric" })}`;

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Payroll ${period}`}
        description={`Payday ${dayLabel(r.pay_date, { weekday: "short", month: "short", day: "numeric" })}`}
        actions={
          <>
            <Badge tone={STATUS_TONE[r.status]}>{r.status}</Badge>
            {r.status === "draft" && <Button variant="ghost" onClick={discard}>Discard draft</Button>}
            {r.status === "draft" && <Button onClick={() => setConfirm(true)}>Release payslips</Button>}
          </>
        }
      />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Gross pay" value={peso(r.totals.gross)} />
        <Stat label="Deductions" value={peso(r.totals.deductions)} />
        <Stat label="Take-home total" value={peso(r.totals.net)} note={`${r.totals.people} people`} />
        <Stat label="Employer contributions" value={peso(r.totals.employer)} note="SSS, EC, PhilHealth, Pag-IBIG" />
      </div>
      <Card title="Payslips">
        <Table
          rows={r.payslips}
          onRowClick={(s) => setSlip({ ...s, period_start: r.period_start, period_end: r.period_end, pay_date: r.pay_date, business_name: businessName })}
          columns={[
            { key: "full_name", header: "Name", render: (s) => <span className="font-medium">{s.full_name}<span className="block text-xs font-normal text-stone-500">{s.position ?? ""}</span></span> },
            { key: "days", header: "Days", align: "right", render: (s) => s.detail.attendance?.present ?? "–" },
            { key: "late", header: "Late", align: "right", render: (s) => dur(s.detail.attendance?.lateMin) },
            { key: "ot", header: "OT", align: "right", render: (s) => dur(s.detail.attendance?.approvedOtMin) },
            { key: "gross", header: "Gross", align: "right", render: (s) => peso(s.gross) },
            { key: "deductions", header: "Deductions", align: "right", render: (s) => peso(s.deductions) },
            { key: "net", header: "Take-home", align: "right", render: (s) => <b>{peso(s.net)}</b> },
          ]}
        />
      </Card>

      <Modal open={!!slip} title="Payslip" onClose={() => setSlip(null)} footer={<Button variant="secondary" onClick={() => window.print()}>Print</Button>}>
        {slip && <PayslipView slip={slip} />}
      </Modal>
      <Modal open={confirm} title="Release payslips?" onClose={() => setConfirm(false)} footer={<><Button variant="ghost" onClick={() => setConfirm(false)}>Not yet</Button><Button onClick={release}>Release</Button></>}>
        <p className="text-sm">{r.totals.people} people will see their payslips on My work and on the tablet. Cash advance balances go down by what this payroll deducts. A released payroll cannot be changed.</p>
      </Modal>
    </div>
  );
}

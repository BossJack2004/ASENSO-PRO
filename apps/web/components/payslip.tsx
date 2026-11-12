/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import { peso } from "@/lib/format";
import { dayLabel, dur } from "@/lib/people";

interface Line {
  label: string;
  amount: number;
}

/** Printable payslip. Used by the staff member's own page and by payroll. */
export function PayslipView({ slip }: { slip: any }) {
  const d = slip.detail;
  const period = `${dayLabel(slip.period_start, { month: "short", day: "numeric" })} to ${dayLabel(slip.period_end, { month: "short", day: "numeric", year: "numeric" })}`;
  const rows = (lines: Line[]) =>
    lines.map((l, i) => (
      <div key={i} className="flex justify-between gap-4 py-1">
        <span className="text-stone-600">{l.label}</span>
        <span className={`tabular-nums ${l.amount < 0 ? "text-red-700" : ""}`}>{peso(l.amount)}</span>
      </div>
    ));
  return (
    <div className="payslip space-y-4 text-sm">
      <div className="flex items-start justify-between gap-4 border-b border-stone-200 pb-3">
        <div>
          <p className="font-semibold text-navy">{slip.business_name ?? "Payslip"}</p>
          <p className="text-stone-500">Pay period {period}{slip.pay_date ? ` · paid ${dayLabel(slip.pay_date, { month: "short", day: "numeric" })}` : ""}</p>
        </div>
        <div className="text-right">
          <p className="font-semibold">{slip.full_name}</p>
          <p className="text-stone-500">{[slip.position, slip.employee_no].filter(Boolean).join(" · ")}</p>
        </div>
      </div>
      {d.attendance && (
        <p className="rounded-lg bg-stone-50 px-3 py-2 text-stone-600">
          {d.attendance.present} days present · {d.attendance.leave} on leave · {d.attendance.absent} absent · late {dur(d.attendance.lateMin)} · overtime {dur(d.attendance.approvedOtMin)}
        </p>
      )}
      <div className="grid gap-4 md:grid-cols-2">
        <div>
          <p className="mb-1 font-semibold">Earnings</p>
          {rows(d.earnings)}
          <div className="mt-1 flex justify-between border-t border-stone-200 pt-1 font-semibold"><span>Gross pay</span><span className="tabular-nums">{peso(d.gross)}</span></div>
        </div>
        <div>
          <p className="mb-1 font-semibold">Deductions</p>
          {d.deductions.length ? rows(d.deductions) : <p className="py-1 text-stone-500">None</p>}
          <div className="mt-1 flex justify-between border-t border-stone-200 pt-1 font-semibold"><span>Total deductions</span><span className="tabular-nums">{peso(d.totalDeductions)}</span></div>
        </div>
      </div>
      <div className="flex items-center justify-between rounded-xl bg-navy px-4 py-3 text-white">
        <span>Take-home pay</span>
        <span className="text-2xl font-bold tabular-nums">{peso(d.net)}</span>
      </div>
      {d.employer?.length > 0 && <p className="text-xs text-stone-500">Paid by the business on top of your pay: {d.employer.map((l: Line) => `${l.label} ${peso(l.amount)}`).join(", ")}.</p>}
    </div>
  );
}

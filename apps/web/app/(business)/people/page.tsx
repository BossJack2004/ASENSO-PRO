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
import { label, peso, toCentavos } from "@/lib/format";
import { clock } from "@/lib/people";
import { useMe } from "@/components/me";
import { Badge, Button, Card, ErrorText, Field, Input, Modal, PageHeader, Select, Stat, StatSkeleton, Table, useToast } from "@/components/ui";

const EMPTY = { position: "", employeeNo: "", branchId: "", employmentType: "regular", hiredOn: "", rateType: "daily", rate: "", hoursPerDay: "8", paySchedule: "semi_monthly", daysPerYear: "261", allowance: "", graceMinutes: "5", mobile: "", birthdate: "", address: "", emergencyContact: "", sssNo: "", philhealthNo: "", pagibigNo: "", tin: "" };

/** Everyone on the team: who is on duty now, their position, branch, pay and government numbers. */
export default function TeamPage() {
  const { branches, can } = useMe();
  const toast = useToast();
  const people = useApi<any[]>("/people");
  const pending = useApi<any[]>("/people/leave");
  const [sel, setSel] = useState<any | null>(null);
  const [f, setF] = useState<Record<string, string>>(EMPTY);
  const [error, setError] = useState<string | null>(null);
  const pay = can("payroll.manage");

  const edit = (p: any) => {
    setSel(p);
    setError(null);
    setF({
      position: p.position ?? "", employeeNo: p.employee_no ?? "", branchId: p.branch_id ?? "", employmentType: p.employment_type ?? "regular", hiredOn: p.hired_on ?? "",
      rateType: p.rate_type ?? "daily", rate: p.rate ? String(p.rate / 100) : "", hoursPerDay: String(p.hours_per_day ?? 8), paySchedule: p.pay_schedule ?? "semi_monthly", daysPerYear: String(p.days_per_year ?? 261), allowance: p.allowance ? String(p.allowance / 100) : "", graceMinutes: String(p.grace_minutes ?? 5),
      mobile: p.mobile ?? "", birthdate: p.birthdate ?? "", address: p.address ?? "", emergencyContact: p.emergency_contact ?? "", sssNo: p.sss_no ?? "", philhealthNo: p.philhealth_no ?? "", pagibigNo: p.pagibig_no ?? "", tin: p.tin ?? "",
    });
  };
  const save = async () => {
    setError(null);
    const body: Record<string, unknown> = {
      position: f.position, employeeNo: f.employeeNo, branchId: f.branchId || undefined, employmentType: f.employmentType, hiredOn: f.hiredOn || undefined, graceMinutes: Number(f.graceMinutes) || 0,
      mobile: f.mobile, birthdate: f.birthdate || undefined, address: f.address, emergencyContact: f.emergencyContact, sssNo: f.sssNo, philhealthNo: f.philhealthNo, pagibigNo: f.pagibigNo, tin: f.tin,
    };
    if (pay) Object.assign(body, { rateType: f.rateType, rate: toCentavos(f.rate) ?? 0, hoursPerDay: Number(f.hoursPerDay) || 8, paySchedule: f.paySchedule, daysPerYear: Number(f.daysPerYear) || 261, allowance: toCentavos(f.allowance) ?? 0 });
    try {
      await api(`/people/${sel.id}/profile`, { method: "PUT", body });
      setSel(null);
      toast("Saved");
      people.reload();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const list = people.data;
  const onDuty = list?.filter((p) => p.clocked_in_at).length ?? 0;
  const noRate = list?.filter((p) => !p.rate).length ?? 0;
  const set = (k: string) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });

  return (
    <div className="space-y-6">
      <PageHeader title="Team" description="Add people under Staff & roles. Set their position, schedule rules and pay here." />
      {!list ? <StatSkeleton count={3} /> : (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat label="People" value={list.length} />
          <Stat label="On duty now" value={onDuty} />
          <Stat label="Leave to approve" value={pending.data?.length ?? "–"} href="/people/leave" />
          {pay && <Stat label="No pay rate yet" value={noRate} note={noRate ? "They are left out of payroll" : undefined} />}
        </div>
      )}
      <Card>
        <Table
          rows={list}
          onRowClick={edit}
          empty="No staff yet. Add them under Staff & roles."
          columns={[
            { key: "full_name", header: "Name", render: (p) => <span className="font-medium">{p.full_name}<span className="block text-xs font-normal text-stone-500">{p.roles}</span></span> },
            { key: "position", header: "Position", render: (p) => p.position ?? <span className="text-stone-400">Not set</span> },
            { key: "branch", header: "Branch", render: (p) => p.branch_name ?? "–" },
            { key: "duty", header: "Now", render: (p) => (p.clocked_in_at ? <Badge tone="good">In since {clock(p.clocked_in_at)}</Badge> : <span className="text-stone-400">Off</span>) },
            ...(pay ? [{ key: "rate", header: "Rate", align: "right" as const, render: (p: any) => (p.rate ? `${peso(p.rate)} / ${p.rate_type === "hourly" ? "hour" : p.rate_type === "daily" ? "day" : "month"}` : <Badge tone="warn">Set rate</Badge>) }] : []),
          ]}
        />
      </Card>

      <Modal open={!!sel} title={sel?.full_name ?? ""} onClose={() => setSel(null)} footer={<Button onClick={save}>Save</Button>}>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Position"><Input value={f.position} onChange={set("position")} placeholder="Cashier, Cook, Stylist" /></Field>
          <Field label="Employee no."><Input value={f.employeeNo} onChange={set("employeeNo")} /></Field>
          <Field label="Main branch"><Select value={f.branchId} onChange={set("branchId")}><option value="">Choose…</option>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Select></Field>
          <Field label="Status"><Select value={f.employmentType} onChange={set("employmentType")}>{["regular", "probationary", "contractual", "part_time", "project"].map((t) => <option key={t} value={t}>{label(t)}</option>)}</Select></Field>
          <Field label="Date hired"><Input type="date" value={f.hiredOn} onChange={set("hiredOn")} /></Field>
          <Field label="Grace period (min)" hint="Late counts only past this"><Input inputMode="numeric" value={f.graceMinutes} onChange={set("graceMinutes")} /></Field>
        </div>
        {pay && (
          <fieldset className="mt-2 rounded-xl border border-stone-200 p-3">
            <legend className="px-1 text-sm font-semibold">Pay</legend>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Paid by"><Select value={f.rateType} onChange={set("rateType")}><option value="hourly">Per hour</option><option value="daily">Daily rate</option><option value="monthly">Monthly salary</option></Select></Field>
              <Field label={f.rateType === "hourly" ? "Rate per hour (₱)" : f.rateType === "daily" ? "Daily rate (₱)" : "Monthly salary (₱)"}><Input inputMode="decimal" value={f.rate} onChange={set("rate")} /></Field>
              <Field label="Paid hours a day" hint="Without the break. Used for overtime, late, leave and holiday pay."><Input inputMode="decimal" value={f.hoursPerDay} onChange={set("hoursPerDay")} /></Field>
              <PayPreview f={f} />
              <Field label="Payday"><Select value={f.paySchedule} onChange={set("paySchedule")}><option value="semi_monthly">Twice a month</option><option value="monthly">Monthly</option><option value="weekly">Weekly</option></Select></Field>
              <Field label="Work days a year" hint="261 for 5 days a week, 313 for 6"><Input inputMode="numeric" value={f.daysPerYear} onChange={set("daysPerYear")} /></Field>
              <Field label="Allowance per payday (₱)" hint="Not taxed"><Input inputMode="decimal" value={f.allowance} onChange={set("allowance")} /></Field>
            </div>
          </fieldset>
        )}
        <div className="mt-3 grid grid-cols-2 gap-3">
          <Field label="SSS no."><Input value={f.sssNo} onChange={set("sssNo")} /></Field>
          <Field label="PhilHealth no."><Input value={f.philhealthNo} onChange={set("philhealthNo")} /></Field>
          <Field label="Pag-IBIG MID"><Input value={f.pagibigNo} onChange={set("pagibigNo")} /></Field>
          <Field label="TIN"><Input value={f.tin} onChange={set("tin")} /></Field>
          <Field label="Mobile"><Input value={f.mobile} onChange={set("mobile")} /></Field>
          <Field label="Birthday"><Input type="date" value={f.birthdate} onChange={set("birthdate")} /></Field>
        </div>
        <Field label="Address"><Input value={f.address} onChange={set("address")} /></Field>
        <Field label="Emergency contact"><Input value={f.emergencyContact} onChange={set("emergencyContact")} placeholder="Name, relation, number" /></Field>
        <ErrorText>{error}</ErrorText>
      </Modal>
    </div>
  );
}

/** What one day, one cutoff and one hour of overtime come to with the rate typed in. */
function PayPreview({ f }: { f: Record<string, string> }) {
  const rate = Number(f.rate) || 0;
  const hpd = Number(f.hoursPerDay) || 8;
  const dpy = Number(f.daysPerYear) || 261;
  if (!rate) return null;
  const daily = f.rateType === "hourly" ? rate * hpd : f.rateType === "daily" ? rate : (rate * 12) / dpy;
  const hourly = f.rateType === "hourly" ? rate : daily / hpd;
  const perPay = { semi_monthly: 24, monthly: 12, weekly: 52 }[f.paySchedule as "semi_monthly" | "monthly" | "weekly"] ?? 24;
  const cut = f.rateType === "monthly" ? (rate * 12) / perPay : (daily * dpy) / perPay;
  const fmt = (x: number) => `₱${x.toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  return (
    <div className="col-span-full grid grid-cols-2 gap-x-3 gap-y-2 rounded-2xl bg-page p-3 text-sm sm:grid-cols-4">
      <div><p className="text-xs text-slate-500">Per hour</p><p className="font-semibold tabular-nums">{fmt(hourly)}</p></div>
      <div><p className="text-xs text-slate-500">Per day ({hpd} h)</p><p className="font-semibold tabular-nums">{fmt(daily)}</p></div>
      <div><p className="text-xs text-slate-500">1 h overtime</p><p className="font-semibold tabular-nums">{fmt(hourly * 1.25)}</p></div>
      <div><p className="text-xs text-slate-500">Full cutoff, before deductions</p><p className="font-semibold tabular-nums">{fmt(cut)}</p></div>
    </div>
  );
}

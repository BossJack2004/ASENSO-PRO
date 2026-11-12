/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import { useEffect, useState } from "react";
import { api, qs, useApi } from "@/lib/api";
import { manilaToday, peso, toCentavos } from "@/lib/format";
import { clock, currentCutoff, dayLabel, dur, hm12, previousCutoff, STATUS_TEXT, STATUS_TONE } from "@/lib/people";
import { useMe } from "@/components/me";
import { PayslipView } from "@/components/payslip";
import { Badge, Button, Card, ErrorText, Field, Input, Modal, PageHeader, Select, Skeleton, Table, useToast } from "@/components/ui";

/** Every staff member's own page: clock in and out, schedule, time record, leave, cash advance, payslips. */
export default function MyWorkPage() {
  const { branchId } = useMe();
  const toast = useToast();
  const [cut, setCut] = useState<"current" | "previous">("current");
  const period = cut === "current" ? currentCutoff() : previousCutoff();
  const work = useApi<any>(`/me/work${qs({ from: period.from, to: period.to > manilaToday() ? manilaToday() : period.to })}`);
  const types = useApi<any[]>("/people/leave-types");
  const [now, setNow] = useState(Date.now());
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [caOpen, setCaOpen] = useState(false);
  const [slip, setSlip] = useState<any | null>(null);
  const [busy, setBusy] = useState(false);
  const [lf, setLf] = useState({ leaveTypeId: "", startDate: manilaToday(1), endDate: manilaToday(1), halfDay: false, reason: "" });
  const [ca, setCa] = useState({ amount: "", perPeriod: "", reason: "" });
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  const w = work.data;
  const open = w?.today.open;
  const todayShift = w?.upcoming?.find((s: any) => s.work_date === manilaToday());

  const punch = async () => {
    setBusy(true);
    try {
      await api("/me/clock", { body: { action: open ? "out" : "in", branchId: branchId ?? undefined } });
      toast(open ? "Clocked out" : "Clocked in");
      work.reload();
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setBusy(false);
    }
  };
  const requestLeave = async () => {
    setError(null);
    try {
      await api("/me/leave", { body: { ...lf, endDate: lf.halfDay ? lf.startDate : lf.endDate, reason: lf.reason || undefined } });
      setLeaveOpen(false);
      toast("Leave request sent");
      work.reload();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const requestAdvance = async () => {
    setError(null);
    const amount = toCentavos(ca.amount);
    if (!amount) return setError("Enter an amount");
    try {
      await api("/me/cash-advance", { body: { amount, perPeriod: toCentavos(ca.perPeriod) ?? undefined, reason: ca.reason || undefined } });
      setCaOpen(false);
      toast("Cash advance request sent");
      work.reload();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const cancelLeave = async (id: string) => {
    try {
      await api(`/me/leave/${id}/cancel`, { body: {} });
      work.reload();
    } catch (e) {
      toast((e as Error).message, true);
    }
  };
  const openSlip = async (id: string) => {
    try {
      setSlip(await api(`/me/payslips/${id}`));
    } catch (e) {
      toast((e as Error).message, true);
    }
  };

  if (!w) return <div className="space-y-4"><PageHeader title="My work" /><Skeleton className="h-40" /><Skeleton className="h-64" /></div>;
  const elapsed = open ? Math.max(0, Math.round((now - Date.parse(open.time_in)) / 60000)) : 0;

  return (
    <div className="space-y-6">
      <PageHeader title="My work" description={[w.profile?.position, w.profile?.branch_name].filter(Boolean).join(" · ") || undefined} />

      <section className="grid gap-4 md:grid-cols-[1.3fr_1fr]">
        <div className="rounded-3xl bg-navy p-6 text-white">
          <p className="text-white/70">{dayLabel(manilaToday(), { weekday: "long", month: "long", day: "numeric" })}</p>
          <p className="mt-1 text-2xl font-bold">{todayShift ? `Shift ${hm12(todayShift.start_time)} to ${hm12(todayShift.end_time)}` : "No shift scheduled today"}</p>
          {todayShift?.assignment && <p className="text-white/70">{todayShift.assignment} · {todayShift.branch_name}</p>}
          <div className="mt-6 flex flex-wrap items-end justify-between gap-4">
            <div>
              {open ? (
                <>
                  <p className="text-sm text-white/70">On duty since {clock(open.time_in)}</p>
                  <p className="text-4xl font-bold tabular-nums">{dur(elapsed)}</p>
                </>
              ) : w.today.row?.attendance?.timeOut ? (
                <p className="text-white/80">Done for today: {clock(w.today.row.attendance.timeIn)} to {clock(w.today.row.attendance.timeOut)}</p>
              ) : (
                <p className="text-white/80">You have not clocked in yet.</p>
              )}
            </div>
            {!w.today.row?.attendance?.timeOut && (
              <button onClick={punch} disabled={busy} className={`rounded-2xl px-7 py-4 text-lg font-bold transition active:scale-95 disabled:opacity-60 ${open ? "bg-white text-navy" : "bg-accent text-white"}`}>
                {open ? "Clock out" : "Clock in"}
              </button>
            )}
          </div>
        </div>
        <Card title="Next 7 days">
          {w.upcoming.length === 0 ? (
            <p className="text-sm text-stone-500">No shifts posted yet. Your manager posts the schedule under People.</p>
          ) : (
            <ul className="divide-y divide-stone-100 text-sm">
              {w.upcoming.map((s: any) => (
                <li key={s.work_date} className="flex justify-between py-2">
                  <span className="font-medium">{dayLabel(s.work_date, { weekday: "short", month: "short", day: "numeric" })}</span>
                  <span className="text-stone-600">{hm12(s.start_time)} to {hm12(s.end_time)}{s.assignment ? ` · ${s.assignment}` : ""}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </section>

      <Card
        title="Time record"
        actions={
          <Select value={cut} onChange={(e) => setCut(e.target.value as any)} className="w-auto">
            <option value="current">This cutoff ({dayLabel(currentCutoff().from, { month: "short", day: "numeric" })} to {dayLabel(currentCutoff().to, { day: "numeric" })})</option>
            <option value="previous">Last cutoff</option>
          </Select>
        }
      >
        <div className="mb-3 grid grid-cols-2 gap-2 text-sm sm:grid-cols-5">
          {[
            ["Days present", w.totals.present],
            ["Absent", w.totals.absent],
            ["Hours worked", dur(w.totals.workedMin)],
            ["Late", dur(w.totals.lateMin)],
            ["Approved overtime", dur(w.totals.approvedOtMin)],
          ].map(([k, val]) => (
            <div key={k as string} className="rounded-xl bg-stone-50 px-3 py-2"><p className="text-stone-500">{k}</p><p className="text-lg font-semibold tabular-nums">{val}</p></div>
          ))}
        </div>
        <Table
          rows={[...w.days].reverse()}
          columns={[
            { key: "date", header: "Day", render: (d: any) => dayLabel(d.date, { weekday: "short", month: "short", day: "numeric" }) },
            { key: "status", header: "Status", render: (d: any) => <Badge tone={STATUS_TONE[d.status]}>{d.holiday && d.status !== "present" ? d.holiday.name : d.leave ? d.leave.type : STATUS_TEXT[d.status]}</Badge> },
            { key: "sched", header: "Schedule", render: (d: any) => (d.schedule ? `${hm12(d.schedule.start)} to ${hm12(d.schedule.end)}` : "–") },
            { key: "in", header: "In", render: (d: any) => clock(d.attendance?.timeIn) },
            { key: "out", header: "Out", render: (d: any) => clock(d.attendance?.timeOut) },
            { key: "late", header: "Late", align: "right", render: (d: any) => (d.dtr.lateMin ? <span className="text-red-700">{dur(d.dtr.lateMin)}</span> : "–") },
            { key: "ot", header: "OT", align: "right", render: (d: any) => (d.dtr.overtimeMin ? `${dur(d.dtr.overtimeMin)}${d.attendance?.otApprovedMin ? " ✓" : ""}` : "–") },
          ]}
        />
      </Card>

      <section className="grid gap-4 md:grid-cols-2">
        <Card title="Leave" actions={<Button onClick={() => (setLeaveOpen(true), setError(null), setLf((f) => ({ ...f, leaveTypeId: f.leaveTypeId || w.balances[0]?.id || "" })))}>Request leave</Button>}>
          <div className="grid grid-cols-2 gap-2 text-sm">
            {w.balances.filter((b: any) => b.allowance > 0).map((b: any) => (
              <div key={b.id} className="rounded-xl border border-stone-200 px-3 py-2">
                <p className="text-stone-500">{b.name}</p>
                <p className="text-lg font-semibold">{b.left} <span className="text-sm font-normal text-stone-500">of {b.allowance} left</span></p>
                {b.pending > 0 && <p className="text-xs text-amber-700">{b.pending} waiting for approval</p>}
              </div>
            ))}
          </div>
          {w.requests.length > 0 && (
            <ul className="mt-4 divide-y divide-stone-100 text-sm">
              {w.requests.map((r: any) => (
                <li key={r.id} className="flex items-center justify-between gap-2 py-2">
                  <span>
                    <b>{r.type}</b> · {dayLabel(r.start_date, { month: "short", day: "numeric" })}{r.end_date !== r.start_date && ` to ${dayLabel(r.end_date, { month: "short", day: "numeric" })}`} · {r.days} day{r.days === 1 ? "" : "s"}
                    {r.decision_note && <span className="block text-stone-500">{r.decision_note}</span>}
                  </span>
                  <span className="flex items-center gap-2">
                    <Badge tone={STATUS_TONE[r.status]}>{r.status}</Badge>
                    {r.status === "pending" && <button onClick={() => cancelLeave(r.id)} className="text-stone-500 underline">Cancel</button>}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Payslips" actions={<Button variant="secondary" onClick={() => (setCaOpen(true), setError(null))}>Ask for cash advance</Button>}>
          {w.payslips.length === 0 ? (
            <p className="text-sm text-stone-500">Your payslips show here once payroll is released.</p>
          ) : (
            <ul className="divide-y divide-stone-100 text-sm">
              {w.payslips.map((p: any) => (
                <li key={p.id}>
                  <button onClick={() => openSlip(p.id)} className="flex w-full justify-between py-2.5 text-left hover:text-navy">
                    <span>{dayLabel(p.period_start, { month: "short", day: "numeric" })} to {dayLabel(p.period_end, { month: "short", day: "numeric" })}</span>
                    <span className="font-semibold tabular-nums">{peso(p.net)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {w.advances.length > 0 && (
            <div className="mt-4 border-t border-stone-100 pt-3 text-sm">
              <p className="mb-1 font-semibold">Cash advances</p>
              {w.advances.map((c: any) => (
                <p key={c.id} className="flex justify-between py-1">
                  <span>{peso(c.amount)}{c.reason ? ` · ${c.reason}` : ""}</span>
                  <span className="flex items-center gap-2">{c.status === "active" && <span className="text-stone-500">{peso(c.balance)} left</span>}<Badge tone={STATUS_TONE[c.status]}>{c.status}</Badge></span>
                </p>
              ))}
            </div>
          )}
        </Card>
      </section>

      <Modal open={leaveOpen} title="Request leave" onClose={() => setLeaveOpen(false)} footer={<Button onClick={requestLeave} disabled={!lf.leaveTypeId}>Send request</Button>}>
        <Field label="Type">
          <Select value={lf.leaveTypeId} onChange={(e) => setLf({ ...lf, leaveTypeId: e.target.value })}>
            {(types.data ?? []).map((t) => {
              const b = w.balances.find((x: any) => x.id === t.id);
              return <option key={t.id} value={t.id}>{t.name}{b?.left !== null && b?.left !== undefined ? ` (${b.left} left)` : ""}{t.paid ? "" : ", unpaid"}</option>;
            })}
          </Select>
        </Field>
        <label className="mb-3 flex items-center gap-2 text-sm"><input type="checkbox" checked={lf.halfDay} onChange={(e) => setLf({ ...lf, halfDay: e.target.checked })} /> Half day</label>
        <div className="grid grid-cols-2 gap-3">
          <Field label={lf.halfDay ? "Date" : "From"}><Input type="date" value={lf.startDate} onChange={(e) => setLf({ ...lf, startDate: e.target.value, endDate: e.target.value > lf.endDate ? e.target.value : lf.endDate })} /></Field>
          {!lf.halfDay && <Field label="To"><Input type="date" value={lf.endDate} min={lf.startDate} onChange={(e) => setLf({ ...lf, endDate: e.target.value })} /></Field>}
        </div>
        <Field label="Reason (optional)"><Input value={lf.reason} onChange={(e) => setLf({ ...lf, reason: e.target.value })} placeholder="Check-up, family event" /></Field>
        <ErrorText>{error}</ErrorText>
      </Modal>

      <Modal open={caOpen} title="Ask for a cash advance" onClose={() => setCaOpen(false)} footer={<Button onClick={requestAdvance}>Send request</Button>}>
        <Field label="Amount (₱)"><Input inputMode="decimal" value={ca.amount} onChange={(e) => setCa({ ...ca, amount: e.target.value })} /></Field>
        <Field label="Pay back per payday (₱)" hint="Taken from each payslip until paid. Leave blank to pay it all on the next payday."><Input inputMode="decimal" value={ca.perPeriod} onChange={(e) => setCa({ ...ca, perPeriod: e.target.value })} /></Field>
        <Field label="Reason (optional)"><Input value={ca.reason} onChange={(e) => setCa({ ...ca, reason: e.target.value })} /></Field>
        <ErrorText>{error}</ErrorText>
      </Modal>

      <Modal open={!!slip} title="Payslip" onClose={() => setSlip(null)} footer={<Button variant="secondary" onClick={() => window.print()}>Print</Button>}>
        {slip && <PayslipView slip={slip} />}
      </Modal>
    </div>
  );
}

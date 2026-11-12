/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import { useState } from "react";
import { api, qs, useApi } from "@/lib/api";
import { manilaToday } from "@/lib/format";
import { clock, currentCutoff, dayLabel, dur, fromLocalInput, hm12, previousCutoff, STATUS_TEXT, STATUS_TONE, toLocalInput } from "@/lib/people";
import { Badge, Button, Card, ErrorText, Field, Input, Modal, PageHeader, Select, Skeleton, Table, useToast } from "@/components/ui";

/** Daily time record for everyone in a cutoff. Tap a day to correct it or approve overtime. */
export default function AttendancePage() {
  const toast = useToast();
  const [cut, setCut] = useState<"current" | "previous">("current");
  const p = cut === "current" ? currentCutoff() : previousCutoff();
  const to = p.to > manilaToday() ? manilaToday() : p.to;
  const data = useApi<any>(`/people/attendance${qs({ from: p.from, to })}`);
  const [who, setWho] = useState<string | null>(null);
  const [fix, setFix] = useState<{ person: any; day: any } | null>(null);
  const [f, setF] = useState({ timeIn: "", timeOut: "", ot: "", note: "" });
  const [error, setError] = useState<string | null>(null);

  const person = data.data?.people.find((x: any) => x.userId === who) ?? null;
  const openFix = (day: any) => {
    setError(null);
    setF({ timeIn: toLocalInput(day.attendance?.timeIn) || `${day.date}T${day.schedule?.start ?? "08:00"}`, timeOut: toLocalInput(day.attendance?.timeOut) || `${day.date}T${day.schedule?.end ?? "17:00"}`, ot: String(day.attendance?.otApprovedMin ?? day.dtr.overtimeMin ?? 0), note: day.attendance?.note ?? "" });
    setFix({ person, day });
  };
  const save = async (remove = false) => {
    if (!fix) return;
    setError(null);
    try {
      await api(`/people/${fix.person.userId}/attendance/${fix.day.date}`, { method: "PUT", body: remove ? { remove: true } : { timeIn: fromLocalInput(f.timeIn), timeOut: fromLocalInput(f.timeOut), otApprovedMin: Number(f.ot) || 0, note: f.note || undefined } });
      setFix(null);
      toast("Time record saved");
      data.reload();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Attendance & DTR"
        description="Late, undertime and overtime come from the schedule. Overtime is paid only after you approve it."
        actions={
          <Select value={cut} onChange={(e) => setCut(e.target.value as any)} className="w-auto">
            <option value="current">This cutoff</option>
            <option value="previous">Last cutoff</option>
          </Select>
        }
      />
      {!data.data ? <Skeleton className="h-72" /> : !person ? (
        <Card>
          <Table
            rows={data.data.people}
            onRowClick={(r) => setWho(r.userId)}
            columns={[
              { key: "name", header: "Name", render: (r) => <span className="font-medium">{r.name}</span> },
              { key: "present", header: "Present", align: "right", render: (r) => r.totals.present },
              { key: "absent", header: "Absent", align: "right", render: (r) => (r.totals.absent ? <span className="text-red-700">{r.totals.absent}</span> : 0) },
              { key: "leave", header: "Leave", align: "right", render: (r) => r.totals.leave },
              { key: "hours", header: "Hours", align: "right", render: (r) => dur(r.totals.workedMin) },
              { key: "late", header: "Late", align: "right", render: (r) => (r.totals.lateMin ? <span className="text-red-700">{dur(r.totals.lateMin)}</span> : "–") },
              { key: "ot", header: "OT to approve", align: "right", render: (r) => (r.totals.overtimeMin - r.totals.approvedOtMin > 0 ? <Badge tone="warn">{dur(r.totals.overtimeMin - r.totals.approvedOtMin)}</Badge> : "–") },
            ]}
          />
        </Card>
      ) : (
        <Card title={person.name} actions={<Button variant="ghost" onClick={() => setWho(null)}>Back to everyone</Button>}>
          <Table
            rows={[...person.days].reverse()}
            onRowClick={openFix}
            columns={[
              { key: "date", header: "Day", render: (d: any) => dayLabel(d.date, { weekday: "short", month: "short", day: "numeric" }) },
              { key: "status", header: "Status", render: (d: any) => <Badge tone={STATUS_TONE[d.status]}>{d.leave ? d.leave.type : d.holiday && d.status !== "present" ? d.holiday.name : STATUS_TEXT[d.status]}</Badge> },
              { key: "sched", header: "Schedule", render: (d: any) => (d.schedule ? `${hm12(d.schedule.start)}–${hm12(d.schedule.end)}` : "–") },
              { key: "in", header: "In", render: (d: any) => clock(d.attendance?.timeIn) },
              { key: "out", header: "Out", render: (d: any) => clock(d.attendance?.timeOut) },
              { key: "late", header: "Late", align: "right", render: (d: any) => (d.dtr.lateMin ? dur(d.dtr.lateMin) : "–") },
              { key: "under", header: "Under", align: "right", render: (d: any) => (d.dtr.undertimeMin ? dur(d.dtr.undertimeMin) : "–") },
              { key: "ot", header: "OT", align: "right", render: (d: any) => (d.dtr.overtimeMin ? `${dur(d.dtr.overtimeMin)}${d.attendance?.otApprovedMin ? ` (${dur(d.attendance.otApprovedMin)} ok)` : ""}` : "–") },
              { key: "src", header: "From", render: (d: any) => d.attendance?.source ?? "" },
            ]}
          />
          <p className="mt-3 text-xs text-stone-500">Every correction is saved in the audit log with your name.</p>
        </Card>
      )}

      <Modal open={!!fix} title={fix ? `${fix.person.name} · ${dayLabel(fix.day.date, { weekday: "short", month: "short", day: "numeric" })}` : ""} onClose={() => setFix(null)} footer={<>{fix?.day.attendance && <Button variant="ghost" onClick={() => save(true)}>Remove record</Button>}<Button onClick={() => save()}>Save</Button></>}>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Time in"><Input type="datetime-local" value={f.timeIn} onChange={(e) => setF({ ...f, timeIn: e.target.value })} /></Field>
          <Field label="Time out"><Input type="datetime-local" value={f.timeOut} onChange={(e) => setF({ ...f, timeOut: e.target.value })} /></Field>
        </div>
        <Field label="Approved overtime (minutes)" hint={fix?.day.dtr.overtimeMin ? `Worked ${dur(fix.day.dtr.overtimeMin)} past the schedule` : undefined}><Input inputMode="numeric" value={f.ot} onChange={(e) => setF({ ...f, ot: e.target.value })} /></Field>
        <Field label="Reason for the change"><Input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="Forgot to clock out" /></Field>
        <ErrorText>{error}</ErrorText>
      </Modal>
    </div>
  );
}

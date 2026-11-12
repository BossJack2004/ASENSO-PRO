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
import { addDays, dayLabel, hm12, weekStart } from "@/lib/people";
import { useMe } from "@/components/me";
import { Button, ErrorText, Field, Input, Modal, PageHeader, Select, Skeleton, useToast } from "@/components/ui";

const PRESETS = [
  { name: "Opening", start: "07:00", end: "16:00" },
  { name: "Mid", start: "10:00", end: "19:00" },
  { name: "Closing", start: "13:00", end: "22:00" },
  { name: "Office", start: "08:00", end: "17:00" },
];

/** Week board: one row per person, one column per day. Tap a cell to set or clear a shift. */
export default function SchedulePage() {
  const { branches, branchId } = useMe();
  const toast = useToast();
  const [from, setFrom] = useState(weekStart(manilaToday()));
  const to = addDays(from, 6);
  const days = Array.from({ length: 7 }, (_, i) => addDays(from, i));
  const people = useApi<any[]>("/people");
  const board = useApi<any>(`/people/schedule${qs({ from, to })}`);
  const [cell, setCell] = useState<{ person: any; date: string } | null>(null);
  const [f, setF] = useState({ start: "08:00", end: "17:00", breakMin: "60", assignment: "", branchId: "", wholeWeek: false });
  const [error, setError] = useState<string | null>(null);

  const shiftOf = (uid: string, d: string) => board.data?.shifts.find((s: any) => s.user_id === uid && s.work_date === d);
  const leaveOf = (uid: string, d: string) => board.data?.leaves.find((l: any) => l.user_id === uid && l.start_date <= d && l.end_date >= d);
  const holidayOf = (d: string) => board.data?.holidays.find((h: any) => h.holiday_date === d);

  const open = (person: any, date: string) => {
    const s = shiftOf(person.id, date);
    setError(null);
    setF({ start: s?.start_time ?? "08:00", end: s?.end_time ?? "17:00", breakMin: String(s?.break_min ?? 60), assignment: s?.assignment ?? "", branchId: s?.branch_id ?? person.branch_id ?? branchId ?? branches[0]?.id ?? "", wholeWeek: false });
    setCell({ person, date });
  };
  const save = async (clear = false) => {
    if (!cell) return;
    setError(null);
    const dates = f.wholeWeek ? days.slice(0, 6) : [cell.date];
    try {
      await api("/people/schedule", { method: "PUT", body: { items: dates.map((d) => (clear ? { userId: cell.person.id, workDate: d, clear: true } : { userId: cell.person.id, workDate: d, branchId: f.branchId, start: f.start, end: f.end, breakMin: Number(f.breakMin) || 0, assignment: f.assignment || undefined })) } });
      setCell(null);
      board.reload();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  /** Copies last week's shifts onto this week. Existing shifts this week are replaced. */
  const copyLastWeek = async () => {
    try {
      const prev = await api<any>(`/people/schedule${qs({ from: addDays(from, -7), to: addDays(from, -1) })}`);
      if (!prev.shifts.length) return toast("Last week has no shifts to copy", true);
      await api("/people/schedule", { method: "PUT", body: { items: prev.shifts.map((s: any) => ({ userId: s.user_id, workDate: addDays(s.work_date, 7), branchId: s.branch_id, start: s.start_time, end: s.end_time, breakMin: s.break_min, assignment: s.assignment ?? undefined })) } });
      toast(`Copied ${prev.shifts.length} shifts`);
      board.reload();
    } catch (e) {
      toast((e as Error).message, true);
    }
  };

  const list = (people.data ?? []).filter((p) => !branchId || !p.branch_id || p.branch_id === branchId);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Schedules"
        description="Staff see their shifts on My work and on the tablet."
        actions={
          <>
            <Button variant="secondary" onClick={() => setFrom(addDays(from, -7))} aria-label="Previous week">‹</Button>
            <span className="min-w-40 text-center text-sm font-semibold">{dayLabel(from, { month: "short", day: "numeric" })} to {dayLabel(to, { month: "short", day: "numeric" })}</span>
            <Button variant="secondary" onClick={() => setFrom(addDays(from, 7))} aria-label="Next week">›</Button>
            <Button variant="ghost" onClick={copyLastWeek}>Copy last week</Button>
          </>
        }
      />
      {!board.data || !people.data ? <Skeleton className="h-72" /> : (
        <div className="overflow-x-auto rounded-2xl bg-white ring-1 ring-stone-200">
          <table className="w-full min-w-[760px] border-collapse text-sm">
            <thead>
              <tr>
                <th className="sticky left-0 z-10 w-40 bg-white p-3 text-left font-semibold">Staff</th>
                {days.map((d) => {
                  const h = holidayOf(d);
                  return (
                    <th key={d} className={`p-2 text-left font-semibold ${d === manilaToday() ? "text-accent" : ""}`}>
                      {dayLabel(d)}
                      {h && <span className="block text-[11px] font-normal text-amber-700">{h.name}</span>}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {list.map((p) => (
                <tr key={p.id} className="border-t border-stone-100">
                  <td className="sticky left-0 z-10 bg-white p-3 font-medium">{p.full_name}<span className="block text-xs font-normal text-stone-500">{p.position ?? ""}</span></td>
                  {days.map((d) => {
                    const s = shiftOf(p.id, d);
                    const l = leaveOf(p.id, d);
                    return (
                      <td key={d} className="p-1 align-top">
                        <button onClick={() => open(p, d)} className={`h-16 w-full rounded-xl p-2 text-left text-xs transition ${s ? "bg-navy text-white hover:bg-navy-2" : l ? "bg-amber-50 text-amber-900" : "border border-dashed border-stone-200 text-stone-400 hover:border-stone-400"}`}>
                          {s ? (
                            <>
                              <b className="block text-[13px]">{hm12(s.start_time)}–{hm12(s.end_time)}</b>
                              {s.assignment}
                            </>
                          ) : l ? (
                            <>{l.type}{l.status === "pending" ? " (asked)" : ""}</>
                          ) : (
                            "Rest day"
                          )}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal
        open={!!cell}
        title={cell ? `${cell.person.full_name} · ${dayLabel(cell.date, { weekday: "long", month: "short", day: "numeric" })}` : ""}
        onClose={() => setCell(null)}
        footer={<><Button variant="ghost" onClick={() => save(true)}>Make rest day</Button><Button onClick={() => save()}>Save shift</Button></>}
      >
        <div className="mb-3 flex flex-wrap gap-2">
          {PRESETS.map((p) => (
            <button key={p.name} onClick={() => setF({ ...f, start: p.start, end: p.end })} className={`rounded-full px-3 py-1.5 text-sm ring-1 ${f.start === p.start && f.end === p.end ? "bg-navy text-white ring-navy" : "ring-stone-300"}`}>
              {p.name} {hm12(p.start)}–{hm12(p.end)}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-3 gap-3">
          <Field label="Start"><Input type="time" value={f.start} onChange={(e) => setF({ ...f, start: e.target.value })} /></Field>
          <Field label="End"><Input type="time" value={f.end} onChange={(e) => setF({ ...f, end: e.target.value })} /></Field>
          <Field label="Break (min)"><Input inputMode="numeric" value={f.breakMin} onChange={(e) => setF({ ...f, breakMin: e.target.value })} /></Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Assigned to" hint="Counter, kitchen, delivery"><Input value={f.assignment} onChange={(e) => setF({ ...f, assignment: e.target.value })} /></Field>
          <Field label="Branch"><Select value={f.branchId} onChange={(e) => setF({ ...f, branchId: e.target.value })}>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Select></Field>
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.wholeWeek} onChange={(e) => setF({ ...f, wholeWeek: e.target.checked })} /> Same for Monday to Saturday this week</label>
        <ErrorText>{error}</ErrorText>
      </Modal>
    </div>
  );
}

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
import { dayLabel, STATUS_TONE } from "@/lib/people";
import { useMe } from "@/components/me";
import { Badge, Button, Card, ErrorText, Field, Input, Modal, PageHeader, Select, Table, useToast } from "@/components/ui";

/** Leave approvals, leave types and the holiday calendar. */
export default function LeavePage() {
  const { can, me } = useMe();
  const toast = useToast();
  const [status, setStatus] = useState("pending");
  const reqs = useApi<any[]>(`/people/leave${qs({ status })}`);
  const types = useApi<any[]>("/people/leave-types");
  const year = manilaToday().slice(0, 4);
  const hol = useApi<any[]>(`/people/holidays${qs({ year })}`);
  const [sel, setSel] = useState<any | null>(null);
  const [note, setNote] = useState("");
  const [typeEdit, setTypeEdit] = useState<any | null>(null);
  const [hf, setHf] = useState({ date: "", name: "", kind: "special" });
  const [error, setError] = useState<string | null>(null);
  const pay = can("payroll.manage");

  const decide = async (approve: boolean) => {
    try {
      await api(`/people/leave/${sel.id}/decide`, { body: { approve, note: note || undefined } });
      setSel(null);
      toast(approve ? "Leave approved" : "Leave declined");
      reqs.reload();
    } catch (e) {
      toast((e as Error).message, true);
    }
  };
  const saveType = async (archive = false) => {
    setError(null);
    try {
      await api("/people/leave-types", { body: { id: typeEdit.id, name: typeEdit.name, paid: typeEdit.paid, daysPerYear: Number(typeEdit.days) || 0, archive } });
      setTypeEdit(null);
      types.reload();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const addHoliday = async () => {
    try {
      await api("/people/holidays", { body: hf });
      setHf({ date: "", name: "", kind: "special" });
      hol.reload();
    } catch (e) {
      toast((e as Error).message, true);
    }
  };
  const removeHoliday = async (id: string) => {
    try {
      await api(`/people/holidays/${id}`, { method: "DELETE" });
      hol.reload();
    } catch (e) {
      toast((e as Error).message, true);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Leave & holidays" />
      <Card
        title="Leave requests"
        actions={
          <Select value={status} onChange={(e) => setStatus(e.target.value)} className="w-auto">
            <option value="pending">Waiting for you</option>
            <option value="approved">Approved</option>
            <option value="rejected">Declined</option>
            <option value="all">All</option>
          </Select>
        }
      >
        <Table
          rows={reqs.data}
          onRowClick={(r) => r.status === "pending" && (me?.isOwner || r.user_id !== me?.user.id) && (setSel(r), setNote(""))}
          empty={status === "pending" ? "No leave waiting for approval." : "Nothing here."}
          columns={[
            { key: "full_name", header: "Name", render: (r) => <span className="font-medium">{r.full_name}</span> },
            { key: "type", header: "Type", render: (r) => `${r.type}${r.paid ? "" : " (unpaid)"}` },
            { key: "dates", header: "Dates", render: (r) => `${dayLabel(r.start_date, { month: "short", day: "numeric" })}${r.end_date !== r.start_date ? ` to ${dayLabel(r.end_date, { month: "short", day: "numeric" })}` : ""}` },
            { key: "days", header: "Days", align: "right", render: (r) => r.days },
            { key: "reason", header: "Reason", render: (r) => r.reason ?? "" },
            { key: "status", header: "", render: (r) => <Badge tone={STATUS_TONE[r.status]}>{r.status}</Badge> },
          ]}
        />
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        <Card title="Leave types" actions={pay && <Button variant="secondary" onClick={() => (setTypeEdit({ name: "", paid: true, days: "5" }), setError(null))}>Add type</Button>}>
          <ul className="divide-y divide-stone-100 text-sm">
            {(types.data ?? []).map((t) => (
              <li key={t.id}>
                <button disabled={!pay} onClick={() => (setTypeEdit({ id: t.id, name: t.name, paid: !!t.paid, days: String(t.days_per_year) }), setError(null))} className="flex w-full justify-between py-2 text-left disabled:cursor-default">
                  <span>{t.name}{!t.paid && <span className="text-stone-500"> · unpaid</span>}</span>
                  <span className="text-stone-600">{t.days_per_year ? `${t.days_per_year} days a year` : "No limit"}</span>
                </button>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-stone-500">The Labor Code gives 5 days of service incentive leave after one year of service.</p>
        </Card>

        <Card title={`Holidays ${year}`}>
          <ul className="max-h-80 divide-y divide-stone-100 overflow-y-auto text-sm">
            {(hol.data ?? []).map((h) => (
              <li key={h.id} className="flex items-center justify-between gap-2 py-2">
                <span>
                  <b className="tabular-nums">{dayLabel(h.holiday_date, { month: "short", day: "numeric" })}</b> {h.name}
                </span>
                <span className="flex items-center gap-2">
                  <Badge tone={h.kind === "regular" ? "good" : "neutral"}>{h.kind}</Badge>
                  {!h.national && pay && <button onClick={() => removeHoliday(h.id)} className="text-stone-500 underline">Remove</button>}
                </span>
              </li>
            ))}
          </ul>
          {pay && (
            <div className="mt-3 grid grid-cols-[1fr_1.4fr_auto_auto] items-end gap-2">
              <Input type="date" value={hf.date} onChange={(e) => setHf({ ...hf, date: e.target.value })} aria-label="Date" />
              <Input value={hf.name} onChange={(e) => setHf({ ...hf, name: e.target.value })} placeholder="Town fiesta" aria-label="Name" />
              <Select value={hf.kind} onChange={(e) => setHf({ ...hf, kind: e.target.value })} aria-label="Kind"><option value="special">Special</option><option value="regular">Regular</option></Select>
              <Button variant="secondary" onClick={addHoliday} disabled={!hf.date || !hf.name}>Add</Button>
            </div>
          )}
          <p className="mt-2 text-xs text-stone-500">National holidays are loaded for you. Holidays moved by proclamation, Eid and local holidays can be added here.</p>
        </Card>
      </div>

      <Modal open={!!sel} title={sel ? `${sel.full_name}: ${sel.type}` : ""} onClose={() => setSel(null)} footer={<><Button variant="ghost" onClick={() => decide(false)}>Decline</Button><Button onClick={() => decide(true)}>Approve</Button></>}>
        {sel && <p className="mb-3 text-sm">{dayLabel(sel.start_date, { weekday: "short", month: "short", day: "numeric" })}{sel.end_date !== sel.start_date && ` to ${dayLabel(sel.end_date, { weekday: "short", month: "short", day: "numeric" })}`} · {sel.days} day{sel.days === 1 ? "" : "s"}{sel.reason && <><br />{sel.reason}</>}</p>}
        <Field label="Note to the staff member (optional)"><Input value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      </Modal>

      <Modal open={!!typeEdit} title={typeEdit?.id ? "Edit leave type" : "Add leave type"} onClose={() => setTypeEdit(null)} footer={<>{typeEdit?.id && <Button variant="ghost" onClick={() => saveType(true)}>Remove</Button>}<Button onClick={() => saveType()} disabled={!typeEdit?.name}>Save</Button></>}>
        {typeEdit && (
          <>
            <Field label="Name"><Input value={typeEdit.name} onChange={(e) => setTypeEdit({ ...typeEdit, name: e.target.value })} /></Field>
            <Field label="Days a year" hint="0 means no limit"><Input inputMode="decimal" value={typeEdit.days} onChange={(e) => setTypeEdit({ ...typeEdit, days: e.target.value })} /></Field>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={typeEdit.paid} onChange={(e) => setTypeEdit({ ...typeEdit, paid: e.target.checked })} /> Paid leave</label>
            <ErrorText>{error}</ErrorText>
          </>
        )}
      </Modal>
    </div>
  );
}

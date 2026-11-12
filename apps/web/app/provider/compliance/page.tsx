/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import Link from "next/link";
import { useState } from "react";
import { api, useApi } from "@/lib/api";
import { label } from "@/lib/format";
import { Badge, Button, Card, ErrorText, Field, Input, Modal, PageHeader, Select, Table, useToast } from "@/components/ui";

const KINDS = { ptu: "POS Permit to Use", tax_filing: "Tax filing", bir_registration: "BIR registration", other: "Other" } as const;
const STATES = ["todo", "waiting_documents", "submitted", "approved", "filed", "done", "cancelled"];
const tone = (s: string) => (["done", "approved", "filed"].includes(s) ? "good" : s === "cancelled" ? "neutral" : s === "waiting_documents" ? "warn" : "neutral");

/** Work Precodes does for clients: PTU applications and tax filings, with due dates. The business sees the status on its Taxes page. */
export default function Compliance() {
  const toast = useToast();
  const [show, setShow] = useState("open");
  const list = useApi<any[]>(`/provider/compliance?show=${show}`);
  const biz = useApi<any[]>("/provider/businesses");
  const [open, setOpen] = useState<any | null>(null);
  const [f, setF] = useState<any>({});
  const [error, setError] = useState<string | null>(null);
  const start = (row?: any) => { setError(null); setOpen(row ?? {}); setF(row ? { status: row.status, dueDate: row.due_date ?? "", reference: row.reference ?? "", note: row.note ?? "", title: row.title } : { kind: "ptu", status: "todo", title: "", tenantId: "", dueDate: "", reference: "", note: "" }); };
  const save = async () => {
    setError(null);
    try {
      if (open.id) await api(`/provider/compliance/${open.id}`, { method: "PATCH", body: { status: f.status, dueDate: f.dueDate || null, reference: f.reference || null, note: f.note || null, title: f.title } });
      else await api("/provider/compliance", { body: { ...f, dueDate: f.dueDate || undefined, reference: f.reference || undefined, note: f.note || undefined } });
      toast("Saved. The business sees the new status on its Taxes page.");
      setOpen(null);
      list.reload();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const late = (r: any) => r.due_date && r.due_date < new Date().toISOString().slice(0, 10) && !["done", "filed", "approved", "cancelled"].includes(r.status);
  return (
    <div className="space-y-5">
      <PageHeader title="PTU and tax service" description="Permit to Use applications and tax filings you handle for clients. You get a Viber and email alert 3 days before a due date." actions={<Button onClick={() => start()}>New task</Button>} />
      <div className="flex gap-2">{[["open", "Open"], ["all", "All"]].map(([k, l]) => <button key={k} onClick={() => setShow(k)} className={`min-h-10 rounded-full px-4 text-sm font-semibold ${show === k ? "bg-navy text-white" : "bg-white ring-1 ring-line"}`}>{l}</button>)}</div>
      <Card>
        <Table rows={list.data} empty="No tasks" onRowClick={start} columns={[
          { key: "business_name", header: "Business", render: (r) => <Link className="underline" href={`/provider/businesses/${r.tenant_id}`} onClick={(e) => e.stopPropagation()}>{r.business_name}</Link> },
          { key: "title", header: "Task", render: (r) => <><div className="font-medium">{r.title}</div><div className="text-xs text-slate-500">{KINDS[r.kind as keyof typeof KINDS]}{r.reference ? `, ref ${r.reference}` : ""}</div></> },
          { key: "due_date", header: "Due", render: (r) => <span className={late(r) ? "font-semibold text-red-700" : ""}>{r.due_date ?? "–"}{late(r) ? ", late" : ""}</span> },
          { key: "status", header: "Status", render: (r) => <Badge tone={tone(r.status)}>{label(r.status)}</Badge> },
          { key: "assignee", header: "Handled by" },
        ]} />
      </Card>
      <Modal open={!!open} title={open?.id ? open.title : "New task"} onClose={() => setOpen(null)} footer={<Button onClick={save} disabled={!open?.id && (!f.tenantId || !f.title)}>Save</Button>}>
        {!open?.id && (
          <>
            <Field label="Business"><Select value={f.tenantId} onChange={(e) => setF({ ...f, tenantId: e.target.value })}><option value="">Pick a business</option>{(biz.data ?? []).map((b) => <option key={b.tenant_id} value={b.tenant_id}>{b.name}</option>)}</Select></Field>
            <Field label="Kind"><Select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>{Object.entries(KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
          </>
        )}
        <Field label="Task"><Input value={f.title ?? ""} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="PTU for terminal T01, Main branch" /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Status"><Select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>{STATES.map((s) => <option key={s} value={s}>{label(s)}</option>)}</Select></Field>
          <Field label="Due"><Input type="date" value={f.dueDate} onChange={(e) => setF({ ...f, dueDate: e.target.value })} /></Field>
        </div>
        <Field label="Reference" hint="PTU number, OCN, or filing confirmation"><Input value={f.reference} onChange={(e) => setF({ ...f, reference: e.target.value })} /></Field>
        <Field label="Note (only Precodes sees this)"><Input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
        <ErrorText>{error}</ErrorText>
      </Modal>
    </div>
  );
}

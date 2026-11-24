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
import { label, manilaTime } from "@/lib/format";
import { useMe } from "@/components/me";
import { Badge, Button, Card, Field, Input, Modal, PageHeader, Select, Table, useToast } from "@/components/ui";

const STEPS = ["new", "contacted", "demo_done", "signed_up", "not_interested"] as const;
const TONE: Record<string, "warn" | "good" | "neutral" | "bad"> = { new: "warn", contacted: "neutral", demo_done: "neutral", signed_up: "good", not_interested: "bad" };

/** People who asked for a demo on asensopro.online, and where each one is. */
export default function DemoRequests() {
  const { can } = useMe();
  const toast = useToast();
  const list = useApi<any[]>("/provider/demo-requests");
  const [filter, setFilter] = useState<string>("open");
  const [sel, setSel] = useState<any | null>(null);
  const [status, setStatus] = useState("contacted");
  const [note, setNote] = useState("");
  const rows = (list.data ?? []).filter((r) => (filter === "all" ? true : filter === "open" ? !["signed_up", "not_interested"].includes(r.status) : r.status === filter));
  const counts = Object.fromEntries(STEPS.map((s) => [s, (list.data ?? []).filter((r) => r.status === s).length]));
  const save = async () => {
    await api(`/provider/demo-requests/${sel.id}`, { body: { status, note: note || undefined } });
    toast("Saved");
    setSel(null);
    list.reload();
  };
  const contactLink = (c: string) => (c.includes("@") ? `mailto:${c}` : `tel:${c.replace(/[^\d+]/g, "")}`);
  return (
    <div className="space-y-5">
      <PageHeader title="Demo requests" description="From the form on asensopro.online. Call or email within one business day, as the site promises." />
      <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
        {[["open", "To follow up"], ...STEPS.map((s) => [s, label(s).replace(/^./, (c: string) => c.toUpperCase())]), ["all", "All"]].map(([k, l]) => (
          <button key={k} onClick={() => setFilter(k)} className={`min-h-10 shrink-0 rounded-full px-4 text-sm font-semibold ${filter === k ? "bg-navy text-white" : "bg-white text-slate-700 ring-1 ring-line"}`}>{l}{k in counts ? ` ${counts[k]}` : ""}</button>
        ))}
      </div>
      <Card>
        <Table rows={rows} empty="Nothing here" onRowClick={can("provider.businesses.manage") ? (r) => { setSel(r); setStatus(r.status === "new" ? "contacted" : r.status); setNote(r.note ?? ""); } : undefined} columns={[
          { key: "created_at", header: "Asked", render: (r) => manilaTime(r.created_at) },
          { key: "name", header: "Name", render: (r) => <><div className="font-medium">{r.name}</div><div className="text-xs text-slate-500">{r.business_name}</div></> },
          { key: "business_type", header: "Type" },
          { key: "contact", header: "Contact", render: (r) => <a className="underline" href={contactLink(r.contact)} onClick={(e) => e.stopPropagation()}>{r.contact}</a> },
          { key: "status", header: "Status", render: (r) => <Badge tone={TONE[r.status]}>{label(r.status)}</Badge> },
          { key: "note", header: "Note" },
        ]} />
      </Card>
      <Modal open={!!sel} title={sel?.business_name ?? ""} onClose={() => setSel(null)} footer={<Button onClick={save}>Save</Button>}>
        <p className="text-sm">{sel?.name}, <a className="underline" href={sel ? contactLink(sel.contact) : "#"}>{sel?.contact}</a>, {sel?.business_type}</p>
        <Field label="Status"><Select value={status} onChange={(e) => setStatus(e.target.value)}>{STEPS.map((s) => <option key={s} value={s}>{label(s)}</option>)}</Select></Field>
        <Field label="Note"><Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Called, demo on Friday 2 PM" /></Field>
      </Modal>
    </div>
  );
}

/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import { useState } from "react";
import { api, useApi, qs } from "@/lib/api";
import { manilaTime, peso } from "@/lib/format";
import { Button, Card, Field, Input, Modal, PageHeader, Select, Table } from "@/components/ui";

export default function CustomersPage() {
  const [q, setQ] = useState("");
  const list = useApi<any[]>(`/customers${qs({ q })}`);
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ name: "", contact_number: "", email: "", notes: "", sc_pwd_type: "", sc_pwd_id: "" });
  const [hist, setHist] = useState<any | null>(null);
  const history = useApi<any[]>(hist ? `/customers/${hist.id}/history` : null);

  const save = async () => {
    await api("/customers", { body: { ...f, sc_pwd_type: f.sc_pwd_type || undefined, sc_pwd_id: f.sc_pwd_id || undefined } });
    setOpen(false);
    setF({ name: "", contact_number: "", email: "", notes: "", sc_pwd_type: "", sc_pwd_id: "" });
    list.reload();
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Customers" description="Senior and PWD IDs saved here fill in automatically at checkout. Handle personal data under the Data Privacy Act." actions={<Button onClick={() => setOpen(true)}>Add customer</Button>} />
      <Card>
        <Input className="mb-4 max-w-xs" placeholder="Search name or phone" value={q} onChange={(e) => setQ(e.target.value)} />
        <Table rows={list.data} onRowClick={setHist} columns={[{ key: "name", header: "Name" }, { key: "contact_number", header: "Phone" }, { key: "email", header: "Email" }, { key: "sc_pwd_type", header: "SC/PWD", render: (r) => (r.sc_pwd_type ? `${r.sc_pwd_type} ${r.sc_pwd_id}` : "") }, { key: "loyalty_points", header: "Points", align: "right" }]} />
      </Card>
      <Modal open={open} title="Add customer" onClose={() => setOpen(false)} footer={<Button onClick={save} disabled={!f.name || (!!f.sc_pwd_type && !f.sc_pwd_id)}>Save</Button>}>
        <Field label="Name"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Phone"><Input value={f.contact_number} onChange={(e) => setF({ ...f, contact_number: e.target.value })} /></Field>
        <Field label="Email"><Input value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="SC / PWD"><Select value={f.sc_pwd_type} onChange={(e) => setF({ ...f, sc_pwd_type: e.target.value })}><option value="">None</option><option value="SC">Senior Citizen</option><option value="PWD">PWD</option></Select></Field>
          <Field label="ID number"><Input value={f.sc_pwd_id} onChange={(e) => setF({ ...f, sc_pwd_id: e.target.value })} disabled={!f.sc_pwd_type} /></Field>
        </div>
        <Field label="Notes"><Input value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
      </Modal>
      <Modal open={!!hist} title={`Purchases: ${hist?.name ?? ""}`} onClose={() => setHist(null)}>
        <Table rows={history.data} empty="No purchases yet" columns={[{ key: "doc_number", header: "Sale" }, { key: "local_created_at", header: "When", render: (r) => manilaTime(r.local_created_at) }, { key: "total", header: "Total", align: "right", render: (r) => peso(r.total) }]} />
      </Modal>
    </div>
  );
}

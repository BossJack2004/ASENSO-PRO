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
import { useMe } from "@/components/me";
import { Button, Card, Field, Input, Modal, PageHeader, Select, Table } from "@/components/ui";

export default function CustomersPage() {
  const { profile } = useMe();
  const isFreelance = profile.archetype === "freelance";
  const [q, setQ] = useState("");
  const list = useApi<any[]>(`/customers${qs({ q })}`);
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ name: "", contact_number: "", email: "", notes: "", sc_pwd_type: "", sc_pwd_id: "" });
  const [hist, setHist] = useState<any | null>(null);
  const history = useApi<any[]>(hist ? `/customers/${hist.id}/history` : null);
  const points = useApi<{ points: number; history: any[] }>(hist && !isFreelance ? `/customers/${hist.id}/points` : null);
  const [pts, setPts] = useState({ delta: "", note: "" });
  const [ptsError, setPtsError] = useState<string | null>(null);
  const changePoints = async (sign: 1 | -1) => {
    setPtsError(null);
    try {
      await api(`/customers/${hist.id}/points`, { body: { delta: sign * Math.abs(Math.floor(Number(pts.delta))), note: pts.note || (sign < 0 ? "Reward" : "Bonus") } });
      setPts({ delta: "", note: "" });
      await Promise.all([points.reload(), list.reload()]);
    } catch (e) {
      setPtsError((e as Error).message);
    }
  };

  const save = async () => {
    await api("/customers", { body: { ...f, sc_pwd_type: f.sc_pwd_type || undefined, sc_pwd_id: f.sc_pwd_id || undefined } });
    setOpen(false);
    setF({ name: "", contact_number: "", email: "", notes: "", sc_pwd_type: "", sc_pwd_id: "" });
    list.reload();
  };

  return (
    <div className="space-y-6">
      <PageHeader title={profile.nav.customers} description={isFreelance ? "Client directory, billing contacts, and full invoice history. Handle personal data under the Data Privacy Act." : "Senior and PWD IDs saved here fill in automatically at checkout. Handle personal data under the Data Privacy Act."} actions={<Button onClick={() => setOpen(true)}>Add {profile.terms.customerSingular.toLowerCase()}</Button>} />
      <Card>
        <Input className="mb-4 max-w-xs" placeholder="Search name or phone" value={q} onChange={(e) => setQ(e.target.value)} />
        <Table rows={list.data} onRowClick={setHist} columns={[
          { key: "name", header: "Name" },
          { key: "contact_number", header: "Phone" },
          { key: "email", header: "Email" },
          ...(!isFreelance ? [
            { key: "sc_pwd_type", header: "SC/PWD", render: (r: any) => (r.sc_pwd_type ? `${r.sc_pwd_type} ${r.sc_pwd_id}` : "") },
            { key: "loyalty_points", header: "Points", align: "right" as const },
          ] : [{ key: "notes", header: "Notes / TIN" }]),
        ]} />
      </Card>
      <Modal open={open} title={`Add ${profile.terms.customerSingular.toLowerCase()}`} onClose={() => setOpen(false)} footer={<Button onClick={save} disabled={!f.name || (!!f.sc_pwd_type && !f.sc_pwd_id)}>Save</Button>}>
        <Field label={isFreelance ? "Client or company name" : "Name"}><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Phone"><Input value={f.contact_number} onChange={(e) => setF({ ...f, contact_number: e.target.value })} /></Field>
        <Field label="Email"><Input value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
        {!isFreelance && (
          <div className="grid grid-cols-2 gap-3">
            <Field label="SC / PWD"><Select value={f.sc_pwd_type} onChange={(e) => setF({ ...f, sc_pwd_type: e.target.value })}><option value="">None</option><option value="SC">Senior Citizen</option><option value="PWD">PWD</option></Select></Field>
            <Field label="ID number"><Input value={f.sc_pwd_id} onChange={(e) => setF({ ...f, sc_pwd_id: e.target.value })} disabled={!f.sc_pwd_type} /></Field>
          </div>
        )}
        <Field label={isFreelance ? "TIN, billing address & notes" : "Notes"}><Input value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
      </Modal>
      <Modal open={!!hist} title={`${profile.terms.salePlural}: ${hist?.name ?? ""}`} onClose={() => setHist(null)}>
        {!isFreelance && points.data && (
          <div className="mb-4 rounded-lg border border-stone-200 p-3 text-sm">
            <div className="flex items-baseline justify-between"><b>Suki points</b><span className="text-lg font-bold">{points.data.points}</span></div>
            <div className="mt-2 flex flex-wrap items-end gap-2">
              <Input type="number" min={1} inputMode="numeric" placeholder="Points" value={pts.delta} onChange={(e) => setPts({ ...pts, delta: e.target.value })} className="max-w-[7rem]" />
              <Input placeholder="What for (e.g. free coffee)" value={pts.note} onChange={(e) => setPts({ ...pts, note: e.target.value })} className="max-w-xs" />
              <Button variant="secondary" disabled={!Number(pts.delta)} onClick={() => changePoints(-1)}>Use</Button>
              <Button variant="secondary" disabled={!Number(pts.delta)} onClick={() => changePoints(1)}>Give</Button>
            </div>
            {ptsError && <p className="mt-2 text-red-700">{ptsError}</p>}
            {points.data.history.length > 0 && (
              <ul className="mt-2 max-h-32 overflow-auto text-xs text-stone-600">
                {points.data.history.map((h, i) => <li key={i}>{manilaTime(h.created_at)} · {h.points_delta > 0 ? "+" : ""}{h.points_delta} · {h.note ?? ""}</li>)}
              </ul>
            )}
          </div>
        )}
        <Table rows={history.data} empty={`No ${profile.terms.salePlural.toLowerCase()} yet`} columns={[{ key: "doc_number", header: profile.terms.saleSingular }, { key: "local_created_at", header: "When", render: (r) => manilaTime(r.local_created_at) }, { key: "total", header: "Total", align: "right", render: (r) => peso(r.total) }]} />
      </Modal>
    </div>
  );
}

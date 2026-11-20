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
import { manilaTime } from "@/lib/format";
import { useMe } from "@/components/me";
import { Badge, Button, Card, ErrorText, Field, Input, Modal, PageHeader, Table, statusTone, useToast } from "@/components/ui";

export default function BranchesPage() {
  const { branches, reloadBranches, can } = useMe();
  const toast = useToast();
  const devices = useApi<any[]>(can("devices.manage") ? "/devices" : null);
  const lic = useApi("/licenses/current");
  const [edit, setEdit] = useState<any | null>(null);
  const [f, setF] = useState({ code: "", name: "", address: "", contactNumber: "" });
  const [error, setError] = useState<string | null>(null);

  const open = (b?: any) => {
    setError(null);
    setEdit(b ?? {});
    setF({ code: b?.code ?? "", name: b?.name ?? "", address: b?.address ?? "", contactNumber: b?.contact_number ?? "" });
  };
  const save = async () => {
    setError(null);
    try {
      if (edit.id) await api(`/branches/${edit.id}`, { method: "PATCH", body: { name: f.name, address: f.address } });
      else await api("/branches", { body: f });
      setEdit(null);
      await reloadBranches();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const archive = async () => {
    if (!confirm(`Archive ${edit.name}? Its sales history stays.`)) return;
    await api(`/branches/${edit.id}`, { method: "DELETE" });
    setEdit(null);
    await reloadBranches();
  };
  const revoke = async (d: any) => {
    if (!confirm(`Revoke ${d.name}? It will be signed out and cannot sync until registered again. Its unsynced sales stay on the device.`)) return;
    await api(`/devices/${d.id}/revoke`, { method: "POST", body: {} });
    toast("Device revoked");
    devices.reload();
  };
  const branchName = (id: string) => branches.find((b) => b.id === id)?.name ?? id;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Branches & terminals"
        description={lic.data ? `Your plan allows ${lic.data.max_branches} branch(es) and ${lic.data.max_terminals} terminal(s). Using ${lic.data.usage.branches} and ${lic.data.usage.terminals}.` : undefined}
        actions={can("branches.manage") ? <Button onClick={() => open()}>Add branch</Button> : undefined}
      />
      <Card title="Branches">
        <Table rows={branches} onRowClick={can("branches.manage") ? open : undefined} columns={[{ key: "code", header: "Code" }, { key: "name", header: "Name" }, { key: "address", header: "Address" }]} />
      </Card>
      {devices.data && (
        <Card title="Devices" actions={<Link href="/connect" className="inline-flex min-h-10 items-center rounded-xl bg-navy px-4 text-sm font-semibold text-white hover:bg-emerald-900">Connect a device</Link>}>
          {lic.data && (
            <div className="mb-4">
              <div className="flex items-baseline justify-between text-sm"><span className="font-semibold text-navy">{lic.data.usage.terminals} of {lic.data.max_terminals} devices used</span>{lic.data.usage.terminals >= lic.data.max_terminals && <Link href="/subscription" className="font-semibold text-accent underline">Need more? Upgrade</Link>}</div>
              <div className="mt-1.5 h-2 rounded-full bg-stone-100"><div className="h-2 rounded-full bg-accent" style={{ width: `${Math.min(100, (lic.data.usage.terminals / Math.max(1, lic.data.max_terminals)) * 100)}%` }} /></div>
            </div>
          )}
          <ol className="mb-4 grid gap-2 text-sm text-stone-700 md:grid-cols-3">
            <li className="rounded-xl bg-page p-3"><b className="text-navy">1. Install the app</b> on the PC, tablet or phone from <Link href="/downloads" className="underline">Downloads</Link>.</li>
            <li className="rounded-xl bg-page p-3"><b className="text-navy">2. Connect it once:</b> sign in on it as the owner, or press Connect a device here and scan its QR.</li>
            <li className="rounded-xl bg-page p-3"><b className="text-navy">3. Everyone uses their PIN.</b> Staff do not use up device slots. Revoke a device you no longer use to free its slot.</li>
          </ol>
          <Table rows={devices.data} columns={[{ key: "terminal_code", header: "Code" }, { key: "name", header: "Name" }, { key: "branch_id", header: "Branch", render: (r) => branchName(r.branch_id) }, { key: "platform", header: "Platform" }, { key: "app_version", header: "Version" }, { key: "last_seen_at", header: "Last seen", render: (r) => manilaTime(r.last_seen_at) }, { key: "status", header: "Status", render: (r) => <Badge tone={statusTone(r.status)}>{r.status}</Badge> }, { key: "x", header: "", render: (r) => (r.status === "active" ? <Button variant="ghost" onClick={() => revoke(r)}>Revoke</Button> : null) }]} />
        </Card>
      )}
      <Modal open={!!edit} title={edit?.id ? `Edit ${edit.name}` : "Add branch"} onClose={() => setEdit(null)} footer={<>{edit?.id && <Button variant="ghost" onClick={archive}>Archive</Button>}<Button onClick={save}>Save</Button></>}>
        {!edit?.id && <Field label="Code" hint="Short, e.g. MKT or QC2"><Input value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })} maxLength={10} /></Field>}
        <Field label="Name"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Address"><Input value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} /></Field>
        {!edit?.id && <Field label="Contact number"><Input value={f.contactNumber} onChange={(e) => setF({ ...f, contactNumber: e.target.value })} /></Field>}
        <ErrorText>{error}</ErrorText>
      </Modal>
    </div>
  );
}

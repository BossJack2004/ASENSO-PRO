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
import { manilaTime } from "@/lib/format";
import { Badge, Button, Card, ErrorText, Field, Input, Modal, PageHeader, Select, Table, statusTone, useToast } from "@/components/ui";

export default function ProviderLicenses() {
  const toast = useToast();
  const [status, setStatus] = useState("");
  const list = useApi<any[]>(`/provider/licenses${qs({ status })}`);
  const plans = useApi<any[]>("/provider/plans");
  const [genOpen, setGenOpen] = useState(false);
  const [gen, setGen] = useState({ planId: "", count: "1", expiresAt: "" });
  const [created, setCreated] = useState<any[] | null>(null);
  const [sel, setSel] = useState<any | null>(null);
  const [days, setDays] = useState("30");
  const [planId, setPlanId] = useState("");
  const [limits, setLimits] = useState({ maxBranches: "", maxTerminals: "", maxUsers: "" });
  const [error, setError] = useState<string | null>(null);

  const generate = async () => {
    setError(null);
    try {
      const r = await api("/provider/licenses", { body: { planId: gen.planId, count: Number(gen.count), expiresAt: gen.expiresAt ? new Date(gen.expiresAt).toISOString() : undefined } });
      setCreated(r);
      list.reload();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const act = async (action: string, extra: Record<string, unknown> = {}) => {
    setError(null);
    try {
      const r = await api(`/provider/licenses/${sel.id}/actions`, { body: { action, ...extra } });
      toast(`License ${action.replace("_", " ")} done`);
      setSel(r);
      list.reload();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const num = (s: string) => (s ? Number(s) : undefined);

  return (
    <div className="space-y-6">
      <PageHeader title="Licenses" description="Every action is recorded in the provider audit log." actions={<Button onClick={() => (setGenOpen(true), setCreated(null))}>Generate keys</Button>} />
      <Card>
        <div className="mb-4 w-48"><Select value={status} onChange={(e) => setStatus(e.target.value)}><option value="">All</option>{["unused", "active", "suspended", "expired", "cancelled"].map((s) => <option key={s} value={s}>{s}</option>)}</Select></div>
        <Table rows={list.data} onRowClick={(r) => (setSel(r), setError(null))} columns={[{ key: "license_key", header: "Key", render: (r) => <code>{r.license_key}</code> }, { key: "business_name", header: "Business" }, { key: "plan_code", header: "Plan" }, { key: "status", header: "Status", render: (r) => <Badge tone={statusTone(r.status)}>{r.status}</Badge> }, { key: "limits", header: "Limits B/T/U", render: (r) => `${r.max_branches}/${r.max_terminals}/${r.max_users}` }, { key: "expires_at", header: "Expires", render: (r) => manilaTime(r.expires_at) }]} />
      </Card>

      <Modal open={genOpen} title="Generate license keys" onClose={() => setGenOpen(false)} footer={!created ? <Button onClick={generate} disabled={!gen.planId}>Generate</Button> : undefined}>
        {!created ? (
          <>
            <Field label="Plan"><Select value={gen.planId} onChange={(e) => setGen({ ...gen, planId: e.target.value })}><option value="">Choose…</option>{plans.data?.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>
            <Field label="How many"><Input type="number" min={1} max={100} value={gen.count} onChange={(e) => setGen({ ...gen, count: e.target.value })} /></Field>
            <Field label="Fixed expiry (optional)" hint="Blank: the period starts when the business activates the key"><Input type="date" value={gen.expiresAt} onChange={(e) => setGen({ ...gen, expiresAt: e.target.value })} /></Field>
            <ErrorText>{error}</ErrorText>
          </>
        ) : (
          <>
            <p className="text-sm">Give each key to one business. A key activates once.</p>
            <pre className="rounded bg-stone-100 p-2 text-sm">{created.map((c) => c.licenseKey).join("\n")}</pre>
          </>
        )}
      </Modal>

      <Modal open={!!sel} title={sel?.license_key ?? ""} onClose={() => setSel(null)}>
        {sel && (
          <>
            <p className="text-sm">Status <Badge tone={statusTone(sel.status)}>{sel.status}</Badge> · expires {manilaTime(sel.expires_at)}</p>
            <div className="flex flex-wrap gap-2">
              {sel.status === "active" && <Button variant="danger" onClick={() => act("suspend")}>Suspend</Button>}
              {(sel.status === "suspended" || sel.status === "expired") && sel.tenant_id && <Button onClick={() => act("reactivate")}>Reactivate</Button>}
              {sel.status !== "cancelled" && <Button variant="ghost" onClick={() => confirm("Revoke permanently?") && act("revoke")}>Revoke</Button>}
            </div>
            <div className="grid grid-cols-1 items-end gap-2 sm:grid-cols-3">
              <Field label="Extend by days"><Input type="number" value={days} onChange={(e) => setDays(e.target.value)} /></Field>
              <Button variant="secondary" onClick={() => act("extend", { days: Number(days) })}>Extend</Button>
            </div>
            <div className="grid grid-cols-1 items-end gap-2 sm:grid-cols-3">
              <div className="col-span-2"><Field label="Change plan"><Select value={planId} onChange={(e) => setPlanId(e.target.value)}><option value="">Choose…</option>{plans.data?.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field></div>
              <Button variant="secondary" disabled={!planId} onClick={() => act("change_plan", { planId })}>Apply</Button>
            </div>
            <div className="grid grid-cols-2 items-end gap-2 sm:grid-cols-4">
              <Field label="Branches"><Input type="number" placeholder={String(sel.max_branches)} value={limits.maxBranches} onChange={(e) => setLimits({ ...limits, maxBranches: e.target.value })} /></Field>
              <Field label="Terminals"><Input type="number" placeholder={String(sel.max_terminals)} value={limits.maxTerminals} onChange={(e) => setLimits({ ...limits, maxTerminals: e.target.value })} /></Field>
              <Field label="Users"><Input type="number" placeholder={String(sel.max_users)} value={limits.maxUsers} onChange={(e) => setLimits({ ...limits, maxUsers: e.target.value })} /></Field>
              <Button variant="secondary" onClick={() => act("set_limits", { maxBranches: num(limits.maxBranches), maxTerminals: num(limits.maxTerminals), maxUsers: num(limits.maxUsers) })}>Set</Button>
            </div>
            <ErrorText>{error}</ErrorText>
          </>
        )}
      </Modal>
    </div>
  );
}

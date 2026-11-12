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
import { api, useApi, qs } from "@/lib/api";
import { industryLabel } from "@precodes/core";
import { label, manilaTime } from "@/lib/format";
import { useMe } from "@/components/me";
import { Badge, Button, Field, Input, Modal, PageHeader, Table, statusTone, useToast } from "@/components/ui";

type Filter = "all" | "paying" | "trial" | "ended" | "suspended";
const FILTERS: [Filter, string][] = [["all", "All"], ["paying", "Paying"], ["trial", "On trial"], ["ended", "Trial or plan ended"], ["suspended", "Suspended"]];

function standing(r: any): Filter {
  if (r.status === "suspended") return "suspended";
  const ended = r.license_status !== "active" || (r.license_expires_at && Date.parse(r.license_expires_at) < Date.now());
  if (ended) return "ended";
  return r.plan_code === "trial" ? "trial" : "paying";
}
const TONE: Record<Filter, "good" | "warn" | "bad" | "neutral"> = { all: "neutral", paying: "good", trial: "warn", ended: "bad", suspended: "bad" };
const TEXT: Record<Filter, string> = { all: "", paying: "Paying", trial: "Trial", ended: "Ended", suspended: "Suspended" };

export default function ProviderBusinesses() {
  const { can } = useMe();
  const toast = useToast();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const list = useApi<any[]>(`/provider/businesses${qs({ q })}`);
  const [sel, setSel] = useState<any | null>(null);
  const [reason, setReason] = useState("");

  const rows = list.data?.filter((r) => filter === "all" || standing(r) === filter);
  const count = (f: Filter) => list.data?.filter((r) => f === "all" || standing(r) === f).length ?? 0;

  const setStatus = async (status: "active" | "suspended") => {
    await api(`/provider/businesses/${sel.tenant_id}/status`, { body: { status, reason } });
    toast(status === "active" ? `${sel.name} reactivated` : `${sel.name} suspended`);
    setSel(null);
    setReason("");
    list.reload();
  };
  const extend = async (n: number) => {
    await api(`/provider/licenses/${sel.license_id}/actions`, { body: { action: "extend", days: n } });
    toast(`${sel.name}: license extended by ${n} days`);
    setSel(null);
    list.reload();
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Businesses" description="Click a business to see its contact details, extend its license or suspend it." />
      <div className="flex flex-wrap items-center gap-2 [&>button]:shrink-0">
        {FILTERS.map(([f, t]) => (
          <button key={f} onClick={() => setFilter(f)} className={`rounded-full border px-3 py-1.5 text-sm ${filter === f ? "border-navy bg-navy text-white" : "border-stone-300 bg-white text-stone-700 hover:border-navy"}`}>
            {t} <span className="tabular-nums opacity-70">{count(f)}</span>
          </button>
        ))}
        <Input className="w-full sm:ml-auto sm:max-w-xs" placeholder="Search name or email" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search businesses" />
      </div>
      <div className="rounded-xl border border-stone-200 bg-white p-2">
        <Table
          rows={rows}
          empty="No businesses match."
          onRowClick={setSel}
          columns={[
            { key: "name", header: "Business", render: (r) => <><div className="font-medium">{r.name}</div><div className="text-xs text-stone-500">{industryLabel(r.industry, r.industry_label, r.business_type)}</div></> },
            { key: "owner_name", header: "Owner", render: (r) => <><div>{r.owner_name}</div><div className="text-xs text-stone-500">{r.email}</div></> },
            { key: "standing", header: "Standing", render: (r) => { const s = standing(r); return <Badge tone={TONE[s]}>{TEXT[s]}</Badge>; } },
            { key: "plan_code", header: "Plan", render: (r) => label(r.plan_code) },
            { key: "license_expires_at", header: "Until", render: (r) => (r.license_expires_at ? String(r.license_expires_at).slice(0, 10) : "–") },
            { key: "terminals", header: "Terminals", align: "right" },
            { key: "created_at", header: "Joined", render: (r) => String(r.created_at).slice(0, 10) },
          ]}
        />
      </div>

      <Modal
        open={!!sel}
        title={sel?.name ?? ""}
        onClose={() => setSel(null)}
        footer={
          can("provider.businesses.manage") &&
          (sel?.status === "active" ? (
            <Button variant="danger" disabled={!reason} onClick={() => setStatus("suspended")}>Suspend business</Button>
          ) : (
            <Button disabled={!reason} onClick={() => setStatus("active")}>Reactivate business</Button>
          ))
        }
      >
        {sel && (
          <>
            <dl className="grid grid-cols-3 gap-x-3 gap-y-2 text-sm">
              <dt className="text-stone-500">Owner</dt><dd className="col-span-2">{sel.owner_name}</dd>
              <dt className="text-stone-500">Contact</dt><dd className="col-span-2">{sel.contact_number}<br />{sel.email}</dd>
              <dt className="text-stone-500">Address</dt><dd className="col-span-2">{sel.address}</dd>
              <dt className="text-stone-500">Website</dt><dd className="col-span-2">{sel.website ? <a href={sel.website} target="_blank" rel="noreferrer" className="text-emerald-800 underline">{sel.website}</a> : "None"}</dd>
              <dt className="text-stone-500">Type</dt><dd className="col-span-2">{industryLabel(sel.industry, sel.industry_label, sel.business_type)}, {label(sel.deployment_mode)}</dd>
              <dt className="text-stone-500">License</dt><dd className="col-span-2"><Badge tone={statusTone(sel.license_status)}>{sel.license_status}</Badge> {label(sel.plan_code)} until {String(sel.license_expires_at ?? "").slice(0, 10)}</dd>
              <dt className="text-stone-500">Size</dt><dd className="col-span-2">{sel.branches} branch(es), {sel.terminals} terminal(s)</dd>
              <dt className="text-stone-500">Joined</dt><dd className="col-span-2">{manilaTime(sel.created_at)}</dd>
            </dl>
            <Link href={`/provider/businesses/${sel.tenant_id}`} className="flex min-h-11 items-center justify-center rounded-xl border border-line bg-white px-4 text-sm font-semibold text-navy">
              Full details: staff, devices, sales, tickets, payments
            </Link>
            {can("provider.builder.manage") && (
              <Link href={`/provider/businesses/${sel.tenant_id}/builder`} className="flex min-h-11 items-center justify-center rounded-xl bg-navy px-4 text-sm font-semibold text-white">
                Open Business Builder: features, tabs, white label
              </Link>
            )}
            {can("provider.licenses.manage") && sel.license_id && (
              <div className="flex flex-wrap gap-2 border-t border-stone-100 pt-3">
                <Button variant="secondary" onClick={() => extend(7)}>Extend 7 days</Button>
                <Button variant="secondary" onClick={() => extend(30)}>Extend 30 days</Button>
              </div>
            )}
            {can("provider.businesses.manage") && (
              <div className="border-t border-stone-100 pt-3">
                <p className="mb-2 text-sm text-stone-600">Suspending signs everyone out of the dashboards. Tablets keep their data and switch to restricted mode when their offline authorization runs out.</p>
                <Field label="Reason, saved in the audit log"><Input value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
              </div>
            )}
          </>
        )}
      </Modal>
    </div>
  );
}

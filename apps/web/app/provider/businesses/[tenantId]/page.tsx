/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useApi } from "@/lib/api";
import { label, manilaTime, peso } from "@/lib/format";
import { industryLabel } from "@precodes/core";
import { useMe } from "@/components/me";
import { Badge, Card, PageHeader, Skeleton, Table, statusTone } from "@/components/ui";

/** One business on one page. Sales are totals only; Precodes never sees line items or customers here. */
export default function ProviderBusinessDetail() {
  const { tenantId } = useParams<{ tenantId: string }>();
  const { can } = useMe();
  const d = useApi<any>(`/provider/businesses/${tenantId}`).data;
  if (!d) return <div className="space-y-3"><Skeleton className="h-10 w-64" /><Skeleton className="h-40 rounded-2xl" /></div>;
  const lic = d.license;
  const daysLeft = lic?.expires_at ? Math.ceil((Date.parse(lic.expires_at) - Date.now()) / 86_400_000) : null;
  const Stat = ({ k, v, n }: { k: string; v: React.ReactNode; n?: React.ReactNode }) => (
    <div className="rounded-2xl border border-line bg-white p-4"><p className="text-sm text-slate-600">{k}</p><p className="mt-1 text-xl font-bold text-navy tabular-nums">{v}</p>{n && <p className="text-xs text-slate-500">{n}</p>}</div>
  );
  return (
    <div className="space-y-5">
      <PageHeader title={d.name} description={`${industryLabel(d.industry, d.industry_label, d.industry)}. Joined ${manilaTime(d.created_at)}.`} actions={<div className="flex flex-wrap gap-2"><Link href="/provider/businesses" className="inline-flex min-h-10 items-center rounded-xl border border-line bg-white px-3 text-sm font-semibold text-navy">All businesses</Link>{can("provider.builder.manage") && <Link href={`/provider/businesses/${tenantId}/builder`} className="inline-flex min-h-10 items-center rounded-xl bg-navy px-3 text-sm font-semibold text-white">Business Builder</Link>}</div>} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat k="Account" v={<Badge tone={statusTone(d.status)}>{label(d.status)}</Badge>} />
        <Stat k="License" v={lic ? `${label(lic.plan_code ?? lic.status)}` : "None"} n={lic ? `${label(lic.status)}${daysLeft !== null ? `, ${daysLeft >= 0 ? `${daysLeft} days left` : "expired"}` : ""}` : undefined} />
        <Stat k="Sales, last 30 days" v={peso(d.sales30d?.total ?? 0)} n={`${d.sales30d?.n ?? 0} sales, last ${d.sales30d?.last_sale_at ? manilaTime(d.sales30d.last_sale_at) : "none"}`} />
        <Stat k="Sync, last 7 days" v={d.sync7d?.errors ? `${d.sync7d.errors} errors` : "No errors"} n={d.sync7d?.at ? `last ${manilaTime(d.sync7d.at)}` : "no sync logged"} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Contact">
          <dl className="grid grid-cols-3 gap-x-3 gap-y-2 text-sm">
            <dt className="text-slate-500">Owner</dt><dd className="col-span-2">{d.owner_name}</dd>
            <dt className="text-slate-500">Email</dt><dd className="col-span-2 break-all"><a className="underline" href={`mailto:${d.email}`}>{d.email}</a></dd>
            <dt className="text-slate-500">Mobile</dt><dd className="col-span-2"><a className="underline" href={`tel:${d.contact_number}`}>{d.contact_number}</a></dd>
            <dt className="text-slate-500">Address</dt><dd className="col-span-2">{d.address}</dd>
            <dt className="text-slate-500">Tax</dt><dd className="col-span-2">{d.vat_registered ? "VAT" : "Non-VAT"}, TIN {d.tin ?? "not set"}</dd>
            <dt className="text-slate-500">Staff login</dt><dd className="col-span-2 break-all"><a className="underline" href={d.loginUrl} target="_blank" rel="noreferrer">{d.loginUrl.replace(/^https?:\/\//, "")}</a></dd>
          </dl>
        </Card>
        <Card title={`Branches (${d.branches.length})`}>
          <Table rows={d.branches} empty="No branches" columns={[{ key: "name", header: "Name" }, { key: "address", header: "Address" }]} />
        </Card>
      </div>
      <Card title={`Staff (${d.staff.length})`}>
        <Table rows={d.staff} columns={[{ key: "full_name", header: "Name" }, { key: "email", header: "Email" }, { key: "roles", header: "Role" }, { key: "status", header: "Status", render: (r) => <Badge tone={statusTone(r.status)}>{label(r.status)}</Badge> }]} />
      </Card>
      <Card title={`Devices (${d.devices.length})`}>
        <Table rows={d.devices} empty="No registered devices" columns={[{ key: "terminal_code", header: "Terminal" }, { key: "platform", header: "Platform", render: (r) => `${label(r.platform)} ${r.app_version ?? ""}` }, { key: "status", header: "Status", render: (r) => <Badge tone={statusTone(r.status)}>{label(r.status)}</Badge> }, { key: "last_seen_at", header: "Last seen", render: (r) => manilaTime(r.last_seen_at) }]} />
      </Card>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Support tickets" actions={<Link href="/provider/support" className="text-sm underline">All tickets</Link>}>
          <Table rows={d.tickets} empty="No tickets" columns={[{ key: "subject", header: "Subject" }, { key: "status", header: "Status", render: (r) => <Badge tone={statusTone(r.status)}>{label(r.status)}</Badge> }, { key: "created_at", header: "Opened", render: (r) => manilaTime(r.created_at) }]} />
        </Card>
        <Card title="Payments">
          <Table rows={d.payments} empty="No payments" columns={[{ key: "created_at", header: "Date", render: (r) => manilaTime(r.created_at) }, { key: "amount", header: "Amount", align: "right", render: (r) => peso(r.amount) }, { key: "status", header: "Status", render: (r) => <Badge tone={statusTone(r.status)}>{label(r.status)}</Badge> }]} />
        </Card>
      </div>
    </div>
  );
}

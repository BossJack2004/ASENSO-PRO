/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import { useApi } from "@/lib/api";
import { manilaTime } from "@/lib/format";
import { Badge, Card, PageHeader, Skeleton, Table } from "@/components/ui";

const mb = (b: number) => `${(b / 1048576).toFixed(b < 10485760 ? 1 : 0)} MB`;

/** How full the database is, what fills it, and the alerts sent to the admin. */
export default function Usage() {
  const d = useApi<any>("/provider/usage").data;
  if (!d) return <Skeleton className="h-60 rounded-2xl" />;
  const color = d.percent >= 80 ? "#B42318" : d.percent >= 60 ? "#FC5E00" : "#0F9D8A";
  return (
    <div className="space-y-5">
      <PageHeader title="Usage and alerts" description="Checked every night. Above 80% you get an email and a Viber message." />
      <Card title="Database storage">
        <div className="h-4 overflow-hidden rounded-full bg-page"><div className="h-4 rounded-full transition-[width] duration-700" style={{ width: `${Math.min(100, d.percent)}%`, background: color }} /></div>
        <p className="mt-2 text-sm text-slate-700"><b className="tabular-nums">{mb(d.usedBytes)}</b> of {mb(d.limitBytes)} ({d.percent}%){d.exact ? "" : ", estimated"}. Photos and backups stored in the database: {d.blobs.n} files, {mb(d.blobs.bytes)}.</p>
        <p className="mt-2 text-sm">{d.r2 ? <Badge tone="good">R2 storage on</Badge> : <><Badge tone="warn">R2 storage off</Badge> <span className="text-slate-600">Photos and backups use database space. Turn on R2 in Cloudflare and uncomment the buckets in apps/api/wrangler.toml.</span></>}</p>
        <dl className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-5">{Object.entries(d.rows).map(([k, v]) => <div key={k} className="rounded-xl bg-page p-3"><dt className="text-slate-500">{k.replace("_", " ")}</dt><dd className="text-lg font-bold tabular-nums text-navy">{Number(v).toLocaleString("en-PH")}</dd></div>)}</dl>
      </Card>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Busiest businesses">
          <Table rows={d.top} columns={[{ key: "name", header: "Business" }, { key: "sales", header: "Sales recorded", align: "right" }]} />
        </Card>
        <Card title="Alerts sent to you">
          <Table rows={d.alerts} empty="No alerts yet" columns={[{ key: "created_at", header: "When", render: (r) => manilaTime(r.created_at) }, { key: "message", header: "Alert" }, { key: "channels", header: "Sent by" }]} />
        </Card>
      </div>
    </div>
  );
}

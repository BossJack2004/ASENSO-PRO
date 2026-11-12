/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import Link from "next/link";
import { api, useApi } from "@/lib/api";
import { industryLabel } from "@precodes/core";
import { peso } from "@/lib/format";
import { useMe } from "@/components/me";
import { Badge, Button, Card, PageHeader, Skeleton, Stat, StatSkeleton, Table, useToast } from "@/components/ui";

const days = (iso: string) => Math.ceil((Date.parse(iso) - Date.now()) / 86_400_000);

/** Precodes home: who is paying, whose trial ends this week, and whether anything is broken. */
export default function ProviderOverview() {
  const { me, can } = useMe();
  const toast = useToast();
  const o = useApi("/provider/overview");
  const d = o.data;

  const extend = async (r: any) => {
    await api(`/provider/licenses/${r.license_id}/actions`, { body: { action: "extend", days: 7 } });
    toast(`${r.name}: trial extended by 7 days`);
    o.reload();
  };

  const problems = d ? d.failed_webhooks + d.failed_integration_jobs + d.sync_errors_24h : 0;
  const maxType = Math.max(1, ...(d?.by_type ?? []).map((t: any) => t.n));

  return (
    <div className="space-y-8">
      <PageHeader title={`Magandang araw, ${me?.user.full_name.split(" ")[0] ?? ""}`} description="Every business on AsensoPro. Their sales and customer records stay private and do not appear here." />
      {o.error && <p className="text-sm text-red-700">{o.error}</p>}
      {!d && !o.error && <><StatSkeleton /><Skeleton className="h-56" /></>}
      {d && (
        <>
          <div className="grid grid-cols-2 gap-3 md:gap-4 lg:grid-cols-4">
            <Stat label="Paying businesses" value={d.paying_businesses} note={`${d.businesses_total} accounts in total`} href="/provider/businesses" />
            <Stat label="On free trial" value={d.trials_active} note={`${d.trials_ending.filter((t: any) => days(t.expires_at) >= 0).length} end within 7 days`} />
            <Stat label="Monthly recurring revenue" value={peso(d.monthly_recurring_revenue)} note="Monthly plans at list price" />
            <Stat label="New sign-ups" value={d.signups_7d} note={`this week, ${d.signups_30d} in 30 days`} />
          </div>

          <Card
            title="Security & threat shield"
            actions={<Link href="/provider/security" className="text-sm font-medium text-emerald-800 underline">Open Security center</Link>}
            className={d.security_critical_events > 0 ? "border-red-300 bg-red-50/40" : undefined}
          >
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1 text-sm">
                {d.security_open_events > 0 ? (
                  <p className="font-medium text-red-800">
                    {d.security_open_events} open security incident{d.security_open_events === 1 ? "" : "s"} ({d.security_critical_events ?? 0} high/critical) — {d.security_attacks_24h ?? 0} blocked hit{(d.security_attacks_24h ?? 0) === 1 ? "" : "s"} in the last 24 hours.
                  </p>
                ) : (
                  <p className="font-medium text-emerald-800">
                    No open attack incidents. {d.security_attacks_24h ?? 0} blocked hit{(d.security_attacks_24h ?? 0) === 1 ? "" : "s"} recorded in the last 24 hours.
                  </p>
                )}
                <p className="text-xs text-stone-500">
                  {d.security_blocked_ips ?? 0} IP address{(d.security_blocked_ips ?? 0) === 1 ? "" : "es"} on active blocklist. View detailed attack logs, posture checks, and one-click fixes in Security center.
                </p>
              </div>
              <Link href="/provider/security">
                <Button variant={d.security_critical_events > 0 ? "danger" : "secondary"}>
                  {d.security_open_events > 0 ? "Review & fix threats" : "View security posture"}
                </Button>
              </Link>
            </div>
          </Card>

          <Card title="Trials to follow up this week" actions={<Link href="/provider/licenses" className="text-sm text-emerald-800 underline">Make license keys</Link>}>
            <Table
              rows={d.trials_ending}
              empty="No trial ends in the next 7 days."
              columns={[
                { key: "name", header: "Business", render: (r) => <><div className="font-medium">{r.name}</div><div className="text-xs text-stone-500">{industryLabel(r.industry, r.industry_label, r.business_type)}</div></> },
                { key: "owner_name", header: "Owner", render: (r) => <><div>{r.owner_name}</div><div className="text-xs text-stone-500">{r.contact_number} {r.email}</div></> },
                { key: "expires_at", header: "Trial ends", render: (r) => { const n = days(r.expires_at); return <Badge tone={n < 0 ? "bad" : n <= 2 ? "warn" : "neutral"}>{n < 0 ? `ended ${-n} day(s) ago` : n === 0 ? "today" : `in ${n} day(s)`}</Badge>; } },
                { key: "act", header: "", align: "right", render: (r) => can("provider.licenses.manage") && <Button variant="secondary" onClick={() => extend(r)}>Extend 7 days</Button> },
              ]}
            />
          </Card>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card title="Latest sign-ups">
              <Table rows={d.recent_signups} empty="No businesses yet." columns={[
                { key: "name", header: "Business", render: (r) => <><div className="font-medium">{r.name}</div><div className="text-xs text-stone-500">{r.owner_name}{r.website ? `, ${r.website}` : ""}</div></> },
                { key: "business_type", header: "Type", render: (r) => industryLabel(r.industry, r.industry_label, r.business_type) },
                { key: "created_at", header: "Joined", render: (r) => <span className="whitespace-nowrap">{String(r.created_at).slice(0, 10)}</span> },
              ]} />
            </Card>
            <Card title="Businesses by type">
              <ul className="space-y-3">
                {d.by_type.map((t: any) => (
                  <li key={t.business_type} className="text-sm">
                    <div className="mb-1 flex justify-between"><span>{industryLabel(t.business_type, t.industry_label, t.business_type)}</span><span className="tabular-nums text-stone-500">{t.n}</span></div>
                    <div className="h-2 rounded-full bg-stone-100"><div className="h-2 rounded-full bg-emerald-800" style={{ width: `${(t.n / maxType) * 100}%` }} /></div>
                  </li>
                ))}
                {d.by_type.length === 0 && <li className="text-sm text-stone-500">No businesses yet.</li>}
              </ul>
            </Card>
          </div>

          <Card title="System health" actions={<Link href="/provider/monitoring" className="text-sm text-emerald-800 underline">Open monitoring</Link>}>
            {problems === 0 && d.open_tickets === 0 && !d.demo_requests_new ? (
              <p className="text-sm text-emerald-800">No failed webhooks, integration jobs or sync errors in the last 24 hours, and no open tickets.</p>
            ) : (
              <dl className="grid gap-4 text-sm sm:grid-cols-4">
                <div><dt className="text-stone-500">Failed webhooks</dt><dd className={`text-xl font-bold ${d.failed_webhooks ? "text-red-700" : ""}`}>{d.failed_webhooks}</dd></div>
                <div><dt className="text-stone-500">Failed integration jobs</dt><dd className={`text-xl font-bold ${d.failed_integration_jobs ? "text-red-700" : ""}`}>{d.failed_integration_jobs}</dd></div>
                <div><dt className="text-stone-500">Sync errors, 24 hours</dt><dd className={`text-xl font-bold ${d.sync_errors_24h ? "text-red-700" : ""}`}>{d.sync_errors_24h}</dd></div>
                <div><dt className="text-stone-500">New demo requests</dt><dd className="text-xl font-bold"><Link href="/provider/demo-requests" className="underline">{d.demo_requests_new ?? 0}</Link></dd></div>
                <div><dt className="text-stone-500">Open support tickets</dt><dd className="text-xl font-bold"><Link href="/provider/support" className="underline">{d.open_tickets}</Link></dd></div>
              </dl>
            )}
            <p className="mt-3 text-xs text-stone-500">{d.terminals_active} terminals active across {d.branches} branches. {d.licenses_unused} unsold license keys on hand.</p>
          </Card>
        </>
      )}
    </div>
  );
}

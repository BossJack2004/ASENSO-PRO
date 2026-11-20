/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import Link from "next/link";
import { useApi, qs } from "@/lib/api";
import { manilaToday, peso } from "@/lib/format";
import { useMe } from "@/components/me";
import { Badge, Card, LiveBadge, PageHeader, Stat, StatSkeleton, Table } from "@/components/ui";
import { SetupChecklist } from "@/components/onboarding";
import { OwnerInsights } from "@/components/insights";
import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Owner and manager overview: today, the last 7 days, branches, and things that need attention. */
export default function Overview() {
  const { me, branchId, branches, can, modules, profile, industryText, isProvider } = useMe();
  const router = useRouter();
  const readyTenant = Boolean(me && !isProvider);
  const canViewOverview = can("reports.branch") || can("reports.financial");
  const staffLanding = !readyTenant || canViewOverview
    ? null
    : can("pos.sell")
      ? "/pos"
      : can("kitchen.view") && ["kitchen_tickets", "order_queue", "tables"].some((m) => modules.includes(m))
        ? "/kitchen"
        : can("tables.serve") && modules.includes("tables")
          ? "/tables"
          : can("appointments.manage") && modules.includes("appointments")
            ? "/appointments"
            : can("stays.manage") && modules.includes("rooms")
              ? "/rooms"
              : can("inventory.view")
                ? "/inventory"
                : "/me";
  useEffect(() => {
    if (isProvider) {
      router.replace(me?.user.has_2fa ? "/provider" : "/account");
      return;
    }
    if (staffLanding) router.replace(staffLanding);
  }, [isProvider, me?.user.has_2fa, staffLanding, router]);
  const activeOverview = readyTenant && canViewOverview;
  const biz = useApi(activeOverview ? "/businesses/me" : null);
  const isFreelance = profile.archetype === "freelance";
  const today = manilaToday();
  const weekAgo = manilaToday(-6);
  const fin = useApi(activeOverview && can("reports.financial") ? `/reports/financial${qs({ from: today, to: today, branchId })}` : null, { live: 15000 });
  const week = useApi<any[]>(activeOverview && can("reports.branch") ? `/reports/sales-summary${qs({ from: weekAgo, to: today, branchId, groupBy: "day" })}` : null, { live: 15000 });
  const byBranch = useApi<any[]>(activeOverview && can("reports.branch") && branches.length > 1 && !branchId ? `/reports/sales-summary${qs({ from: today, to: today, groupBy: "branch" })}` : null, { live: 15000 });
  const lic = useApi(activeOverview ? "/licenses/current" : null);
  const orders = useApi<any[]>(activeOverview && can("integrations.orders") && modules.includes("delivery_platforms") ? `/integrations/orders${qs({ status: "new", branchId })}` : null, { live: 15000 });
  const shifts = useApi<any[]>(activeOverview && can("shifts.approve") && profile.usesCashDrawer ? "/shifts?status=closed" : null);
  const quotes = useApi<any>(activeOverview && isFreelance && can("pos.sell") && modules.includes("quotations") ? "/quotations?status=open" : null);
  const jobs = useApi<any>(activeOverview && isFreelance && can("pos.sell") && branchId && modules.includes("job_orders") ? `/job-orders${qs({ branchId, status: "open" })}` : null);
  const unpaid = useApi<any>(activeOverview && isFreelance && can("customers.manage") && modules.includes("credit") ? "/palista" : null);

  if (!activeOverview) return <StatSkeleton />;

  const todayRow = week.data?.find((r) => r.bucket === today);
  const max = Math.max(1, ...(week.data ?? []).map((r) => r.total_sales));
  const branchName = (id: string) => branches.find((b) => b.id === id)?.name ?? id;

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Magandang araw, ${me?.user.full_name.split(" ")[0] ?? ""}`}
        description={`${biz.data?.name ?? ""}${industryText ? ` · ${industryText}` : ""}${branchId && branches.length > 1 ? `, ${branchName(branchId)}` : ""}. Today is ${today}, Manila time.`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {can("reports.branch") && <LiveBadge at={week.updatedAt} />}
            {isFreelance && modules.includes("quotations") && (
              <Link href="/quotations" className="rounded-md border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-navy hover:bg-stone-50">
                New proposal
              </Link>
            )}
            {can("pos.sell") && (
              <Link href="/pos" className="rounded-md bg-emerald-800 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-900">
                {profile.terms.saleAction}
              </Link>
            )}
          </div>
        }
      />
      {can("settings.manage") || can("subscriptions.manage") ? <SetupChecklist industry={biz.data?.industry} businessType={biz.data?.business_type} /> : null}
      {isFreelance && (
        <div className="grid grid-cols-2 gap-3 md:gap-4 lg:grid-cols-4">
          <Stat
            label="Open proposals"
            value={quotes.data ? peso(quotes.data.totals?.pending ?? 0) : "₱0.00"}
            note={`${quotes.data?.quotations?.length ?? 0} awaiting client approval`}
            href="/quotations"
          />
          <Stat
            label="Active projects"
            value={jobs.data ? (jobs.data.counts?.received ?? 0) + (jobs.data.counts?.in_progress ?? 0) + (jobs.data.counts?.ready ?? 0) : 0}
            note={jobs.data?.counts?.ready ? `${jobs.data.counts.ready} ready for turnover` : "Milestones & deliverables"}
            href="/job-orders"
          />
          <Stat
            label="Unpaid invoices"
            value={unpaid.data ? peso(unpaid.data.total ?? 0) : "₱0.00"}
            note={`${(unpaid.data?.customers ?? []).filter((c: any) => c.credit_balance > 0).length} client(s) with balance`}
            href="/palista"
          />
          <Stat
            label="BIR 8% & 2307 tax"
            value="View estimate"
            note="8% flat vs OSD + Form 2307 credits"
            href="/tax"
          />
        </div>
      )}
      {can("reports.financial") && modules.includes("reports_pro") ? <OwnerInsights /> : <>
      {!week.data && <StatSkeleton />}
      <div className="grid grid-cols-2 gap-3 md:gap-4 lg:grid-cols-4">
        <Stat label={`${profile.terms.salePlural} today`} value={peso(todayRow?.total_sales ?? 0)} note={`${todayRow?.transactions ?? 0} ${profile.terms.salePlural.toLowerCase()}`} />
        {fin.data && <Stat label="Net after refunds" value={peso(fin.data.net_sales)} note={`Refunds ${peso(fin.data.refunds)}`} />}
        {fin.data && <Stat label="Estimated profit today" value={peso(fin.data.estimated_profit)} note="Net of VAT, cost of goods and expenses" />}
        {lic.data && <Stat label="Plan" value={lic.data.plan_code === "trial" ? "Free trial" : <span className="capitalize">{lic.data.plan_code}</span>} note={`${lic.data.usage.terminals} of ${lic.data.max_terminals} terminals, until ${String(lic.data.expires_at).slice(0, 10)}`} href="/subscription" />}
      </div>

      <Card title="Last 7 days">
        <div className="flex h-40 items-end gap-2">
          {(week.data ?? []).map((r) => (
            <div key={r.bucket} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
              <div className={`w-full rounded-t ${r.bucket === today ? "bg-accent" : "bg-navy"}`} style={{ height: `${(r.total_sales / max) * 85}%` }} title={`${peso(r.total_sales)}, ${r.transactions} sales`} />
              <div className="text-xs text-stone-500">{String(r.bucket).slice(5)}</div>
            </div>
          ))}
          {week.data?.length === 0 && <p className="text-sm text-stone-500">No sales in the last 7 days.</p>}
        </div>
      </Card>
      </>}

      <div className="grid gap-6 lg:grid-cols-2">
        {byBranch.data && (
          <Card title="Branches today">
            <Table rows={byBranch.data} columns={[{ key: "bucket", header: "Branch", render: (r) => branchName(r.bucket) }, { key: "transactions", header: "Sales", align: "right" }, { key: "total_sales", header: "Total", align: "right", render: (r) => peso(r.total_sales) }]} />
          </Card>
        )}
        {orders.data && (
          <Card title="New delivery orders" actions={<Link href="/orders" className="text-sm text-emerald-800 underline">Open inbox</Link>}>
            <Table rows={orders.data} empty="No new orders" columns={[{ key: "platform", header: "Platform", render: (r) => <>{r.platform} {r.isTest && <Badge tone="warn">test</Badge>}</> }, { key: "short_code", header: "Order" }, { key: "gross_value", header: "Value", align: "right", render: (r) => peso(r.gross_value) }]} />
          </Card>
        )}
        {shifts.data && (
          <Card title="Shifts waiting for approval" actions={<Link href="/shifts" className="text-sm text-emerald-800 underline">Review</Link>}>
            <Table rows={shifts.data} empty="None" columns={[{ key: "closed_at", header: "Closed", render: (r) => String(r.closed_at).slice(0, 16).replace("T", " ") }, { key: "discrepancy", header: "Over / short", align: "right", render: (r) => <span className={r.discrepancy < 0 ? "text-red-700" : ""}>{peso(r.discrepancy)}</span> }]} />
          </Card>
        )}
      </div>
    </div>
  );
}

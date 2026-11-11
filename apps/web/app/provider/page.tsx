"use client";

import { useApi } from "@/lib/api";
import { peso } from "@/lib/format";
import { PageHeader, Stat } from "@/components/ui";

export default function ProviderOverview() {
  const o = useApi("/provider/overview");
  const d = o.data;
  return (
    <div className="space-y-6">
      <PageHeader title="Precodes overview" description="Platform totals. Business sales and customer data are not visible here." />
      {o.error && <p className="text-sm text-red-700">{o.error}</p>}
      {d && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Stat label="Businesses" value={d.businesses_total} note={`${d.businesses_active} active · ${d.businesses_suspended} suspended`} />
          <Stat label="Active licenses" value={d.licenses_active} note={`${d.licenses_expired} expired · ${d.licenses_unused} unused keys`} />
          <Stat label="Active terminals" value={d.terminals_active} note={`${d.branches} branches`} />
          <Stat label="Monthly recurring revenue" value={peso(d.monthly_recurring_revenue)} note="Active monthly subscriptions at list price" />
          <Stat label="Failed webhooks" value={d.failed_webhooks} />
          <Stat label="Failed integration jobs" value={d.failed_integration_jobs} />
          <Stat label="Sync errors (24 h)" value={d.sync_errors_24h} />
          <Stat label="Open support tickets" value={d.open_tickets} />
        </div>
      )}
    </div>
  );
}

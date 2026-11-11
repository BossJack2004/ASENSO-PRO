"use client";

import { useApi } from "@/lib/api";
import { label, peso } from "@/lib/format";
import { Badge, Card, PageHeader, Stat, statusTone } from "@/components/ui";

export default function SubscriptionPage() {
  const lic = useApi("/licenses/current");
  const sub = useApi("/subscriptions/current");
  return (
    <div className="space-y-6">
      <PageHeader title="Subscription" description="To change plan or renew, contact Precodes IT Solutions. Your data stays intact if the subscription lapses; selling pauses after the grace period." />
      {lic.data && (
        <div className="grid gap-4 sm:grid-cols-3">
          <Stat label="Plan" value={sub.data?.plan_name ?? lic.data.plan_code} note={sub.data ? `${peso(sub.data.price)} · ${label(sub.data.status)}` : undefined} />
          <Stat label="License" value={<Badge tone={statusTone(lic.data.status)}>{lic.data.status}</Badge>} note={`Key ${lic.data.license_key}`} />
          <Stat label="Expires" value={String(lic.data.expires_at).slice(0, 10)} note={`${lic.data.renewal_grace_days}-day renewal grace · devices work offline up to ${lic.data.offline_grace_days} days`} />
        </div>
      )}
      {lic.data && (
        <Card title="Usage">
          <dl className="grid gap-3 text-sm sm:grid-cols-3">
            <div>Branches: <b>{lic.data.usage.branches}</b> of {lic.data.max_branches}</div>
            <div>Terminals: <b>{lic.data.usage.terminals}</b> of {lic.data.max_terminals}</div>
            <div>Users: <b>{lic.data.usage.users}</b> of {lic.data.max_users}</div>
          </dl>
          <p className="mt-4 text-sm text-stone-600">Included features: {lic.data.features.join(", ")}</p>
        </Card>
      )}
    </div>
  );
}

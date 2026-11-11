"use client";

import { useState } from "react";
import { api, useApi } from "@/lib/api";
import { label, peso } from "@/lib/format";
import { useMe } from "@/components/me";
import { Badge, Button, Card, ErrorText, Field, Input, PageHeader, Stat, statusTone } from "@/components/ui";

export default function SubscriptionPage() {
  const { can } = useMe();
  const lic = useApi("/licenses/current");
  const sub = useApi(can("subscriptions.manage") ? "/subscriptions/current" : null);
  const ob = useApi("/onboarding");
  const [key, setKey] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const activate = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setMsg(null);
    try {
      const r = await api("/licenses/activate", { method: "POST", body: { licenseKey: key } });
      setMsg(`License activated. Plan ${r.plan_code}, valid until ${String(r.expires_at).slice(0, 10)}.`);
      setKey("");
      await Promise.all([lic.reload(), sub.reload(), ob.reload()]);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Subscription" description="Buy a license key from Precodes IT Solutions and enter it here. Your products, sales and reports stay intact when a trial or subscription ends; only selling pauses." />
      {ob.data && (
        <div className="grid grid-cols-2 gap-3 md:gap-4 sm:grid-cols-3">
          <Stat label="Status" value={<Badge tone={ob.data.locked ? "bad" : ob.data.trial ? "warn" : "good"}>{ob.data.locked ? "Ended" : ob.data.trial ? "Free trial" : "Active"}</Badge>} note={ob.data.locked ? "Selling is paused" : `${ob.data.daysLeft} day(s) left`} />
          <Stat label="Plan" value={sub.data?.plan_name ?? lic.data?.plan_code ?? ob.data.plan} note={sub.data ? `${peso(sub.data.price)} · ${label(sub.data.status)}` : undefined} />
          <Stat label="Ends" value={String(ob.data.expiresAt).slice(0, 10)} note={lic.data ? `Devices keep working offline up to ${lic.data.offline_grace_days} days` : undefined} />
        </div>
      )}
      {can("subscriptions.manage") && (
        <Card title="Enter a license key">
          <form onSubmit={activate} className="flex flex-wrap items-end gap-3">
            <Field label="License key" hint="Format PCPOS-XXXX-XXXX-XXXX-XXXX"><Input value={key} onChange={(e) => setKey(e.target.value)} placeholder="PCPOS-" required className="w-full font-mono uppercase sm:w-80" /></Field>
            <Button type="submit" disabled={busy || key.trim().length < 10}>{busy ? "Activating…" : "Activate"}</Button>
          </form>
          <ErrorText>{error}</ErrorText>
          {msg && <p className="mt-2 text-sm text-emerald-800">{msg}</p>}
          <p className="mt-3 text-sm text-stone-600">No key yet? Contact Precodes IT Solutions at hello@asensopro.com to buy one.</p>
        </Card>
      )}
      {lic.data && (
        <Card title="Usage">
          <dl className="grid gap-3 text-sm sm:grid-cols-3">
            <div>Branches: <b>{lic.data.usage.branches}</b> of {lic.data.max_branches}</div>
            <div>Terminals: <b>{lic.data.usage.terminals}</b> of {lic.data.max_terminals}</div>
            <div>Users: <b>{lic.data.usage.users}</b> of {lic.data.max_users}</div>
          </dl>
          <p className="mt-4 text-sm text-stone-600">License key {lic.data.license_key} · {lic.data.features.join(", ") || "all core features"}</p>
        </Card>
      )}
    </div>
  );
}

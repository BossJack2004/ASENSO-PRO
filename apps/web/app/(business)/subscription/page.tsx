"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { api, useApi } from "@/lib/api";
import { label, manilaTime, peso } from "@/lib/format";
import { useMe } from "@/components/me";
import { Badge, Button, Card, ErrorText, Field, Input, PageHeader, Skeleton, Stat, StatSkeleton, Table } from "@/components/ui";

function Subscription() {
  const { can } = useMe();
  const owner = can("subscriptions.manage");
  const params = useSearchParams();
  const returned = params.get("payment");
  const lic = useApi("/licenses/current");
  const ob = useApi("/onboarding");
  const plans = useApi<{ onlinePayment: boolean; plans: any[] }>(owner ? "/billing/plans" : null);
  const pays = useApi<any[]>(owner ? "/billing/payments" : null);
  const [key, setKey] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [waiting, setWaiting] = useState<string | null>(returned);

  // Back from HitPay: the webhook usually lands within seconds. Check a few times, then stop.
  useEffect(() => {
    if (!returned) return;
    let tries = 0;
    let stop = false;
    const tick = async () => {
      if (stop) return;
      tries++;
      const p = await api(`/billing/payments/${returned}`).catch(() => null);
      if (p?.status === "completed") {
        setWaiting(null);
        setMsg(`Payment received. ${p.plan_name} is active.`);
        await Promise.all([lic.reload(), ob.reload(), pays.reload()]);
        return;
      }
      if (p && p.status !== "pending") {
        setWaiting(null);
        setError(`Payment ${p.status}. You were not charged; try again.`);
        return;
      }
      if (tries < 8) setTimeout(tick, 3000);
      else setWaiting(null);
    };
    void tick();
    return () => {
      stop = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [returned]);

  const pay = async (planId: string) => {
    setBusy(planId);
    setError(null);
    try {
      const r = await api("/billing/checkout", { body: { planId } });
      window.location.href = r.url;
    } catch (e) {
      setError((e as Error).message);
      setBusy(null);
    }
  };

  const activate = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy("key");
    setError(null);
    setMsg(null);
    try {
      const r = await api("/licenses/activate", { method: "POST", body: { licenseKey: key } });
      setMsg(`License activated. Plan ${r.plan_code}, valid until ${String(r.expires_at).slice(0, 10)}.`);
      setKey("");
      await Promise.all([lic.reload(), ob.reload()]);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const current = lic.data?.plan_code;
  return (
    <div className="space-y-6">
      <PageHeader title="Subscription" description="Your products, sales and reports stay saved when a trial or plan ends. Only selling pauses." />
      {waiting && (
        <div className="ap-fade flex items-center gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-amber-300 border-t-amber-700" />
          Confirming your payment with HitPay. This usually takes a few seconds.
        </div>
      )}
      {msg && <p className="ap-fade rounded-2xl bg-green-50 p-4 text-sm font-medium text-green-800">{msg}</p>}
      <ErrorText>{error}</ErrorText>

      {!ob.data ? <StatSkeleton count={3} /> : (
        <div className="grid grid-cols-2 gap-3 md:gap-4 sm:grid-cols-3">
          <Stat label="Status" value={<Badge tone={ob.data.locked ? "bad" : ob.data.trial ? "warn" : "good"}>{ob.data.locked ? "Ended" : ob.data.trial ? "Free trial" : "Active"}</Badge>} note={ob.data.locked ? "Selling is paused" : `${ob.data.daysLeft} day(s) left`} />
          <Stat label="Plan" value={<span className="capitalize">{ob.data.trial ? "Free trial" : label(current ?? ob.data.plan)}</span>} />
          <Stat label="Ends" value={String(ob.data.expiresAt).slice(0, 10)} note={lic.data ? `Devices keep working offline up to ${lic.data.offline_grace_days} days` : undefined} />
        </div>
      )}

      {owner && (
        <section>
          <h2 className="mb-3 text-lg font-bold text-navy">Plans</h2>
          {!plans.data ? (
            <div className="grid gap-4 md:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-56" />)}</div>
          ) : (
            <div className="grid gap-4 md:grid-cols-3">
              {plans.data.plans.map((p) => {
                const isCurrent = !ob.data?.trial && current === p.code && !ob.data?.locked;
                return (
                  <div key={p.id} className={`flex flex-col rounded-2xl border bg-white p-5 transition ${isCurrent ? "border-navy ring-1 ring-navy" : "border-stone-200/80 hover:-translate-y-0.5 hover:shadow-lg"}`}>
                    <div className="flex items-center justify-between">
                      <h3 className="text-lg font-bold text-navy">{p.name}</h3>
                      {isCurrent && <Badge tone="good">Current</Badge>}
                    </div>
                    <div className="mt-3 text-3xl font-bold tracking-tight text-navy">{peso(p.price)}<span className="text-base font-medium text-stone-500">/{p.billing_period === "yearly" ? "year" : "month"}</span></div>
                    <ul className="mt-4 flex-1 space-y-1.5 text-sm text-stone-600">
                      <li>{p.max_branches} branch{p.max_branches === 1 ? "" : "es"}</li>
                      <li>{p.max_terminals} tablet or counter{p.max_terminals === 1 ? "" : "s"}</li>
                      <li>{p.max_users} staff logins</li>
                    </ul>
                    {plans.data!.onlinePayment ? (
                      <Button className="mt-5 min-h-12 w-full" disabled={!!busy} onClick={() => pay(p.id)}>{busy === p.id ? "Opening HitPay…" : isCurrent ? "Renew" : "Pay and activate"}</Button>
                    ) : (
                      <p className="mt-5 text-xs text-stone-500">Online payment is not on yet. Contact Precodes IT Solutions at hello@asensopro.com for a license key.</p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
          {plans.data?.onlinePayment && <p className="mt-3 text-xs text-stone-500">Payments go through HitPay: GCash, Maya, GrabPay, cards and online banking. The plan activates as soon as HitPay confirms.</p>}
        </section>
      )}

      {owner && (
        <Card title="Have a license key?">
          <form onSubmit={activate} className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex-1"><Field label="License key" hint="Format PCPOS-XXXX-XXXX-XXXX-XXXX"><Input value={key} onChange={(e) => setKey(e.target.value)} placeholder="PCPOS-" required className="font-mono uppercase" /></Field></div>
            <Button type="submit" disabled={busy === "key" || key.trim().length < 10}>{busy === "key" ? "Activating…" : "Activate"}</Button>
          </form>
        </Card>
      )}

      {owner && (
        <Card title="Payment history">
          <Table rows={pays.data} empty="No online payments yet." columns={[
            { key: "plan_name", header: "Plan" },
            { key: "amount", header: "Amount", align: "right", render: (r) => peso(r.amount) },
            { key: "status", header: "Status", render: (r) => <Badge tone={r.status === "completed" ? "good" : r.status === "pending" ? "warn" : "bad"}>{r.status}</Badge> },
            { key: "created_at", header: "Date", render: (r) => manilaTime(r.created_at) },
          ]} />
        </Card>
      )}

      {lic.data && (
        <Card title="Usage">
          <dl className="grid gap-3 text-sm sm:grid-cols-3">
            <div>Branches: <b>{lic.data.usage.branches}</b> of {lic.data.max_branches}</div>
            <div>Terminals: <b>{lic.data.usage.terminals}</b> of {lic.data.max_terminals}</div>
            <div>Users: <b>{lic.data.usage.users}</b> of {lic.data.max_users}</div>
          </dl>
          <p className="mt-4 text-sm text-stone-600">License key {lic.data.license_key}</p>
        </Card>
      )}
    </div>
  );
}

export default function SubscriptionPage() {
  return (
    <Suspense>
      <Subscription />
    </Suspense>
  );
}

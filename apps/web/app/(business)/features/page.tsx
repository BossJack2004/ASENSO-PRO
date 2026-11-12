/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import Link from "next/link";
import { PLANS } from "@precodes/core";
import { useEffect, useState } from "react";
import { api, useApi } from "@/lib/api";
import { useMe } from "@/components/me";
import { Badge, Button, Card, PageHeader, Skeleton, useToast } from "@/components/ui";

const ORDER = ["Business tools", "Selling", "Food service", "Bookings and services", "Stock", "Health", "Stay", "Channels"];

/** The owner switches features on or off. Turning one off hides it; nothing is deleted. */
export default function FeaturesPage() {
  const { me } = useMe();
  const toast = useToast();
  const f = useApi<{ plan: string; trial: boolean; items: { id: string; label: string; description: string; group: string; on: boolean; inPlan: boolean; firstPlan: string }[] }>("/business/features");
  const [on, setOn] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (f.data) setOn(new Set(f.data.items.filter((i) => i.on).map((i) => i.id))); }, [f.data]);
  if (!f.data) return <Skeleton className="h-96 rounded-2xl" />;
  const before = new Set(f.data.items.filter((i) => i.on).map((i) => i.id));
  const dirty = before.size !== on.size || [...on].some((x) => !before.has(x));
  const toggle = (id: string) => {
    const n = new Set(on);
    if (n.has(id)) { n.delete(id); if (id === "staff_hr") n.delete("payroll"); } else { n.add(id); if (id === "payroll") n.add("staff_hr"); }
    setOn(n);
  };
  const save = async () => {
    setBusy(true);
    try {
      await api("/business/features", { method: "PUT", body: { on: [...on] } });
      toast("Saved. Menus update now; tablets update on the next sync.");
      window.location.reload();
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const groups = ORDER.map((g) => ({ g, items: f.data!.items.filter((i) => i.group === g) })).filter((x) => x.items.length);
  return (
    <div className="space-y-5 pb-24">
      <PageHeader title="Features" description={f.data.trial ? "Everything is open during your free trial. Switch on what you use; after the trial, your plan decides what stays." : "Switch on what you use. Turning a feature off hides it and keeps its data."} />
      {groups.map(({ g, items }) => (
        <Card key={g} title={g}>
          <div className="grid gap-2 sm:grid-cols-2">
            {items.map((i) => {
              const active = on.has(i.id);
              const plan = PLANS.find((p) => p.code === i.firstPlan);
              return (
                <div key={i.id} className={`flex items-start gap-3 rounded-2xl border p-3 ${active ? "border-navy bg-page" : "border-line"}`}>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-slate-900">{i.label}</p>
                    <p className="text-xs text-slate-500">{i.description}</p>
                    {!i.inPlan && <p className="mt-1 text-xs"><Badge tone="warn">In {plan?.name ?? "Pro"} plan</Badge> {me?.isOwner && <Link href="/subscription" className="ml-1 underline">Upgrade or add it</Link>}</p>}
                  </div>
                  <button type="button" role="switch" aria-checked={active} aria-label={i.label} disabled={!i.inPlan || !me?.isOwner} onClick={() => toggle(i.id)} className={`relative h-7 w-12 shrink-0 rounded-full transition ${active ? "bg-navy" : "bg-stone-300"} disabled:opacity-40`}>
                    <span className={`absolute top-0.5 size-6 rounded-full bg-white shadow transition-all ${active ? "left-[22px]" : "left-0.5"}`} />
                  </button>
                </div>
              );
            })}
          </div>
        </Card>
      ))}
      {dirty && me?.isOwner && (
        <div className="fixed inset-x-0 bottom-20 z-30 mx-auto flex max-w-md items-center justify-between gap-3 rounded-2xl bg-navy p-3 text-white shadow-xl md:bottom-6">
          <span className="text-sm">You have changes</span>
          <div className="flex gap-2"><Button variant="secondary" onClick={() => f.data && setOn(new Set(f.data.items.filter((i) => i.on).map((i) => i.id)))}>Undo</Button><Button onClick={save} disabled={busy}>{busy ? "Saving…" : "Save"}</Button></div>
        </div>
      )}
    </div>
  );
}

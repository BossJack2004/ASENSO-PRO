/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import { useEffect, useState } from "react";
import { api, useApi, usePolling, qs } from "@/lib/api";
import { label } from "@/lib/format";
import { useBranchRequired } from "@/components/me";
import { Button, PageHeader, useToast } from "@/components/ui";

const NEXT: Record<string, string> = { queued: "preparing", preparing: "ready", ready: "served" };
const ACTION: Record<string, string> = { queued: "Start", preparing: "Ready", ready: "Served / picked up" };

/**
 * Kitchen display. Open it on a TV or tablet in the kitchen. New tickets
 * appear within 5 seconds. For fast food, the Ready column doubles as the
 * pickup screen: show it to customers on a second display.
 */
export default function KitchenPage() {
  const { branchId, prompt } = useBranchRequired();
  const toast = useToast();
  const tickets = useApi<any[]>(branchId ? `/kitchen/tickets${qs({ branchId })}` : null);
  const [now, setNow] = useState(Date.now());
  const [pickup, setPickup] = useState(false);

  // 15 s keeps a kitchen screen current at about 240 requests an hour, and stops while the tab is hidden.
  usePolling(tickets.reload, 15_000);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(t);
  }, []);

  if (!branchId) return <div><PageHeader title="Kitchen screen" />{prompt}</div>;

  const move = async (t: any, to: string) => {
    try {
      await api(`/kitchen/tickets/${t.id}/status`, { body: { status: to } });
      tickets.reload();
    } catch (e) {
      toast((e as Error).message, true);
    }
  };
  const mins = (t: any) => Math.floor((now - Date.parse(t.created_at)) / 60_000);
  const cols = ["queued", "preparing", "ready"];

  if (pickup)
    return (
      <div className="fixed inset-0 z-50 bg-stone-900 p-8 text-white" onClick={() => setPickup(false)}>
        <h1 className="mb-8 text-4xl font-bold">Ready for pickup</h1>
        <div className="flex flex-wrap gap-6">{tickets.data?.filter((t) => t.status === "ready").map((t) => <div key={t.id} className="rounded-xl bg-emerald-600 px-10 py-6 text-7xl font-bold tabular-nums">{t.ticket_number}</div>)}</div>
        <p className="mt-12 text-stone-400">Preparing: {tickets.data?.filter((t) => t.status !== "ready").map((t) => t.ticket_number).join("  ")}</p>
      </div>
    );

  return (
    <div className="space-y-4">
      <PageHeader title="Kitchen screen" description="Oldest first. Tickets turn red after 15 minutes." actions={<Button variant="secondary" onClick={() => setPickup(true)}>Customer pickup screen</Button>} />
      <div className="grid gap-4 lg:grid-cols-3">
        {cols.map((c) => (
          <div key={c}>
            <h2 className="mb-2 text-sm font-semibold uppercase text-stone-500">{label(c)} ({tickets.data?.filter((t) => t.status === c).length ?? 0})</h2>
            <div className="space-y-3">
              {tickets.data?.filter((t) => t.status === c).map((t) => (
                <div key={t.id} className={`rounded-lg border bg-white p-3 ${mins(t) >= 15 && c !== "ready" ? "border-red-500" : "border-stone-200"}`}>
                  <div className="flex items-baseline justify-between">
                    <span className="text-2xl font-bold tabular-nums">#{t.ticket_number}</span>
                    <span className="text-sm text-stone-600">{t.table_label ? `Table ${t.table_label}` : label(t.channel ?? "")} · {mins(t)} min</span>
                  </div>
                  {t.label && <div className="text-sm text-stone-600">{t.label}</div>}
                  <ul className="my-2 space-y-1">
                    {t.items.map((i: any) => (
                      <li key={i.id} className="text-base">
                        <b>{i.quantity}×</b> {i.name}
                        {i.modifiers?.length > 0 && <div className="pl-6 text-sm text-stone-600">{i.modifiers.map((m: any) => m.name ?? m).join(", ")}</div>}
                        {i.notes && <div className="pl-6 text-sm text-amber-800">{i.notes}</div>}
                      </li>
                    ))}
                  </ul>
                  <div className="flex gap-2">
                    <Button className="flex-1" onClick={() => move(t, NEXT[c])}>{ACTION[c]}</Button>
                    {c === "queued" && <Button variant="ghost" onClick={() => confirm("Cancel this ticket?") && move(t, "cancelled")}>Cancel</Button>}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

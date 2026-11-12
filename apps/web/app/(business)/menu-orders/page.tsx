/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, qs, useApi, usePolling } from "@/lib/api";
import { manilaTime, peso } from "@/lib/format";
import { useBranchRequired } from "@/components/me";
import { Badge, Button, Card, Input, PageHeader, Skeleton, useToast } from "@/components/ui";

const TONE: Record<string, "neutral" | "good" | "warn" | "bad"> = { pending: "warn", paid: "good", cancelled: "bad", expired: "neutral" };
const LABEL: Record<string, string> = { pending: "Waiting for payment", paid: "Paid", cancelled: "Cancelled", expired: "Expired" };

/** Orders from the digital menu. The cashier charges them at the POS; unpaid ones are never made. */
export default function MenuOrders() {
  const { branchId, prompt } = useBranchRequired();
  const router = useRouter();
  const toast = useToast();
  const [num, setNum] = useState("");
  const list = useApi<any[]>(branchId ? `/menu-orders${qs({ branchId })}` : null);
  usePolling(list.reload, 8000);
  const openNumber = async () => {
    try { const o = await api(`/menu-orders/by-number/${encodeURIComponent(num)}`); setNum(""); charge(o); } catch (e) { toast((e as Error).message, true); }
  };
  const charge = (o: any) => {
    if (o.state !== "pending") return toast(`${o.number} is ${LABEL[o.state].toLowerCase()}.`, true);
    router.push(`/pos?menuOrder=${o.id}`);
  };
  if (prompt) return prompt;
  return (
    <div className="space-y-4">
      <PageHeader title="Menu orders" description="Scan the customer's code on the Sell screen, or type their number here. Charge first; the kitchen gets it after payment." />
      <form onSubmit={(e) => { e.preventDefault(); void openNumber(); }} className="flex gap-2"><Input inputMode="numeric" placeholder="Order number, like 123" value={num} onChange={(e) => setNum(e.target.value)} /><Button type="submit">Charge</Button></form>
      {!list.data ? <Skeleton className="h-40" /> : list.data.length === 0 ? <Card><p className="text-sm text-stone-600">No orders yet today.</p></Card> : (
        <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {list.data.map((o) => (
            <li key={o.id} className="rounded-2xl border border-stone-200 bg-white p-4">
              <div className="flex items-center justify-between"><b className="tabular-nums">{o.number}</b><Badge tone={TONE[o.state]}>{LABEL[o.state]}</Badge></div>
              <div className="text-sm text-stone-600">{o.table_label ?? "Counter"}{o.customer_name ? ` · ${o.customer_name}` : ""} · {manilaTime(o.created_at)}</div>
              <ul className="mt-2 text-sm">{o.items.map((i: any, k: number) => <li key={k}>{i.quantity} × {i.name}{i.modifiers?.length ? ` + ${i.modifiers.map((m: any) => m.name).join(", ")}` : ""}</li>)}</ul>
              <div className="mt-2 flex items-center justify-between"><b className="tabular-nums">{peso(o.total)}</b>{o.state === "pending" && <div className="flex gap-2"><Button variant="ghost" onClick={async () => { await api(`/menu-orders/${o.id}/cancel`, { body: {} }); list.reload(); }}>Cancel</Button><Button onClick={() => charge(o)}>Charge</Button></div>}</div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

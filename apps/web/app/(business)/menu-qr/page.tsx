/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import { useState } from "react";
import { api, qs, useApi } from "@/lib/api";
import { useBranchRequired, useMe } from "@/components/me";
import { Badge, Button, Card, PageHeader, Skeleton, useToast } from "@/components/ui";
import { Qr } from "@/components/qr";

/**
 * Digital menu QR codes: one for the counter, or one per table. Print them,
 * replace one if a photo of it is going around, or make a menu view-only.
 */
export default function MenuQrPage() {
  const { branchId, prompt } = useBranchRequired();
  const { modules } = useMe();
  const toast = useToast();
  const list = useApi<any[]>(branchId ? `/menu-qr${qs({ branchId })}` : null);
  const [busy, setBusy] = useState(false);
  const make = async (allTables: boolean) => {
    setBusy(true);
    try { const r = await api("/menu-qr", { body: { branchId, allTables, label: allTables ? undefined : "Counter" } }); toast(`${r.created} QR code${r.created === 1 ? "" : "s"} made`); list.reload(); }
    catch (e) { toast((e as Error).message, true); } finally { setBusy(false); }
  };
  const patch = async (id: string, body: object) => { await api(`/menu-qr/${id}`, { method: "PATCH", body }); list.reload(); };
  const replace = async (id: string) => {
    if (!confirm("Make a new code for this QR? The old printout stops working and its unpaid orders are cancelled. Print the new one.")) return;
    await api(`/menu-qr/${id}/replace`, { body: {} }); list.reload(); toast("New code made. Print it.");
  };
  if (prompt) return prompt;
  return (
    <div className="space-y-4">
      <PageHeader title="Digital menu" description="Customers scan, order and show their code at the cashier. Nothing is made until it is paid." actions={<div className="flex gap-2"><Button variant="secondary" disabled={busy} onClick={() => make(false)}>Counter QR</Button>{modules.includes("tables") && <Button disabled={busy} onClick={() => make(true)}>QR for every table</Button>}</div>} />
      {list.data?.length ? <Button variant="secondary" onClick={() => window.open(`/menu-qr/print?branchId=${branchId}`, "_blank")}>Print all QR cards</Button> : null}
      {!list.data ? <Skeleton className="h-40" /> : list.data.length === 0 ? <Card><p className="text-sm text-stone-600">Make a counter QR, or one for each table, then print and place them.</p></Card> : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {list.data.map((q) => (
            <li key={q.id} className="rounded-2xl border border-stone-200 bg-white p-4">
              <div className="flex items-start justify-between gap-2"><b>{q.table_label ? `Table ${q.table_label}` : q.label}</b><Badge tone={!q.active ? "bad" : q.ordering ? "good" : "neutral"}>{!q.active ? "Off" : q.ordering ? "Ordering" : "View only"}</Badge></div>
              <div className="mt-3 flex justify-center"><Qr text={q.url} size={140} /></div>
              <a href={q.url} target="_blank" rel="noreferrer" className="mt-2 block truncate text-center text-xs underline">{q.url}</a>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button variant="ghost" onClick={() => patch(q.id, { ordering: !q.ordering })}>{q.ordering ? "View only" : "Allow ordering"}</Button>
                <Button variant="ghost" onClick={() => patch(q.id, { active: !q.active })}>{q.active ? "Turn off" : "Turn on"}</Button>
                <Button variant="ghost" onClick={() => replace(q.id)}>New code</Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

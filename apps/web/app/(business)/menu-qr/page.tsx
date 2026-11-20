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
 * Ways customers order without queuing: a QR at the counter or on each table
 * (they order on their phone), and a self-order kiosk on the business's own
 * touch screen or tablet. Either way they get a code; the cashier scans it,
 * the order is in the cart, and nothing is made until it is paid.
 */
export default function MenuQrPage() {
  const { branchId, prompt } = useBranchRequired();
  const { modules } = useMe();
  const toast = useToast();
  const list = useApi<any[]>(branchId ? `/menu-qr${qs({ branchId })}` : null);
  const [busy, setBusy] = useState(false);
  const make = async (body: object, what: string) => {
    setBusy(true);
    try {
      const r = await api("/menu-qr", { body: { branchId, ...body } });
      toast(`${r.created} ${what} made`);
      list.reload();
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setBusy(false);
    }
  };
  const patch = async (id: string, body: object) => { await api(`/menu-qr/${id}`, { method: "PATCH", body }); list.reload(); };
  const replace = async (id: string) => {
    if (!confirm("Make a new code for this QR? The old printout stops working and its unpaid orders are cancelled. Print the new one.")) return;
    await api(`/menu-qr/${id}/replace`, { body: {} }); list.reload(); toast("New code made. Print it.");
  };
  const print = (id?: string) => window.open(`/menu-qr/print${qs({ branchId, id })}`, "_blank");
  if (prompt) return prompt;

  const kiosks = (list.data ?? []).filter((q) => q.kiosk);
  const qrs = (list.data ?? []).filter((q) => !q.kiosk);

  return (
    <div className="space-y-6">
      <PageHeader title="Digital menu and kiosk" description="Customers order by themselves and show a code at the counter. The cashier scans it, the order is in the cart, and nothing is made until it is paid." />

      <div className="grid gap-4 md:grid-cols-2">
        <Card title="Self-order kiosk">
          <p className="text-sm text-stone-600">For your own touch screen, TV or tablet near the entrance. Customers pick Dine in or Take out, choose from the menu, and get a QR for the cashier.</p>
          <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm text-stone-600">
            <li>Make a kiosk below.</li>
            <li>On the touch screen or tablet, open its link in the browser and set it to full screen.</li>
            <li>At the cashier, tap Scan and scan the customer's code.</li>
          </ol>
          <Button className="mt-4" disabled={busy} onClick={() => make({ kiosk: true }, "kiosk")}>Make a kiosk</Button>
        </Card>
        <Card title="QR on tables and at the counter">
          <p className="text-sm text-stone-600">Customers scan with their own phone, order, and show the code at the counter. Print one for the counter, or one for each table.</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button variant="secondary" disabled={busy} onClick={() => make({ label: "Counter" }, "QR code")}>Counter QR</Button>
            {modules.includes("tables") && <Button variant="secondary" disabled={busy} onClick={() => make({ allTables: true }, "QR codes")}>QR for every table</Button>}
            {qrs.length > 0 && <Button variant="ghost" onClick={() => print()}>Print all QR cards</Button>}
          </div>
        </Card>
      </div>

      {!list.data ? <Skeleton className="h-40" /> : (
        <>
          {kiosks.length > 0 && (
            <section>
              <h2 className="mb-3 font-semibold text-navy">Kiosks</h2>
              <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {kiosks.map((q) => (
                  <li key={q.id} className="rounded-2xl border border-stone-200 bg-white p-4">
                    <div className="flex items-start justify-between gap-2"><b className="text-navy">{q.label}</b><Badge tone={q.active ? "good" : "bad"}>{q.active ? "On" : "Off"}</Badge></div>
                    <p className="mt-2 break-all rounded-xl bg-page px-3 py-2 font-mono text-xs text-stone-600">{q.url}</p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <a href={q.url} target="_blank" rel="noreferrer" className="inline-flex min-h-10 items-center rounded-xl bg-navy px-4 text-sm font-semibold text-white">Open kiosk</a>
                      <Button variant="ghost" onClick={() => { navigator.clipboard?.writeText(q.url); toast("Link copied"); }}>Copy link</Button>
                      <Button variant="ghost" onClick={() => patch(q.id, { active: !q.active })}>{q.active ? "Turn off" : "Turn on"}</Button>
                      <Button variant="ghost" onClick={() => replace(q.id)}>New link</Button>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {qrs.length > 0 && (
            <section>
              <h2 className="mb-3 font-semibold text-navy">QR codes</h2>
              <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {qrs.map((q) => (
                  <li key={q.id} className="rounded-2xl border border-stone-200 bg-white p-4">
                    <div className="flex items-start justify-between gap-2"><b className="text-navy">{q.table_label ? `Table ${q.table_label}` : q.label}</b><Badge tone={!q.active ? "bad" : q.ordering ? "good" : "neutral"}>{!q.active ? "Off" : q.ordering ? "Ordering" : "View only"}</Badge></div>
                    <div className="mt-3 flex justify-center"><Qr text={q.url} size={140} /></div>
                    <a href={q.url} target="_blank" rel="noreferrer" className="mt-2 block truncate text-center text-xs underline">{q.url}</a>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Button onClick={() => print(q.id)}>Print this card</Button>
                      <Button variant="ghost" onClick={() => patch(q.id, { ordering: !q.ordering })}>{q.ordering ? "View only" : "Allow ordering"}</Button>
                      <Button variant="ghost" onClick={() => patch(q.id, { active: !q.active })}>{q.active ? "Turn off" : "Turn on"}</Button>
                      <Button variant="ghost" onClick={() => replace(q.id)}>New code</Button>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}

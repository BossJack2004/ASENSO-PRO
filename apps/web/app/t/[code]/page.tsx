/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import { use, useEffect, useState } from "react";
import { Qr } from "@/components/qr";

const STEPS = ["received", "in_progress", "ready", "claimed"];
const LABEL: Record<string, string> = { received: "Received", in_progress: "Being worked on", ready: "Ready for pick-up", claimed: "Claimed" };
const fmt = (iso?: string | null) => (iso ? new Date(iso).toLocaleString("en-PH", { timeZone: "Asia/Manila", dateStyle: "medium", timeStyle: "short" }) : "");
const peso = (c: number) => `₱${(c / 100).toLocaleString("en-PH", { minimumFractionDigits: 2 })}`;

/** Public page a customer opens from the QR or link on their claim stub. */
export default function Track({ params }: { params: Promise<{ code: string }> }) {
  const { code } = use(params);
  const [d, setD] = useState<any>(null);
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    fetch(`/api/proxy/public/track/${encodeURIComponent(code)}`).then(async (r) => (r.ok ? setD(await r.json()) : setMissing(true))).catch(() => setMissing(true));
  }, [code]);
  return (
    <main className="mx-auto min-h-screen max-w-md bg-[#F2F4F8] p-5 text-[#02205F]">
      {missing ? (
        <p className="mt-20 text-center">We could not find this stub. Check the code, or ask the shop.</p>
      ) : !d ? (
        <p className="mt-20 text-center">Loading…</p>
      ) : d.kind === "quotation" ? (
        <QuoteView code={code} d={d} onAccepted={() => setD({ ...d, status: "accepted", statusLabel: "Accepted" })} />
      ) : d.kind === "booking" ? (
        <div className="mt-8 rounded-3xl bg-white p-6 shadow-sm">
          <div className="text-sm text-stone-500">{d.business}</div>
          <h1 className="mt-1 text-2xl font-bold">{d.title}</h1>
          <p className="text-stone-600">{d.eventDate} {d.eventTime}{d.venue ? ` · ${d.venue}` : ""}{d.pax ? ` · ${d.pax} guests` : ""}</p>
          <p className="mt-4 text-xl font-semibold text-[#FC5E00]">{d.statusLabel}</p>
          {d.balance > 0 && d.status !== "completed" && <p className="mt-1 text-sm">Balance: <b>{peso(d.balance)}</b></p>}
          <p className="mt-2 text-sm text-stone-500">{d.number}</p>
        </div>
      ) : d.kind === "membership" ? (
        <div className="mt-8 rounded-3xl bg-white p-6 text-center shadow-sm">
          <div className="text-sm text-stone-500">{d.business}</div>
          <h1 className="mt-1 text-2xl font-bold">{d.firstName}</h1>
          <div className="text-stone-600">{d.plan} · {d.number}</div>
          <p className={`mt-4 text-xl font-semibold ${d.state === "active" ? "text-[#FC5E00]" : "text-stone-500"}`}>{d.statusLabel}</p>
          {d.endsOn && <p className="mt-1 text-sm">Valid until {d.endsOn}{d.visitsLeft !== null && d.visitsLeft !== undefined ? ` · ${d.visitsLeft} visits left` : ""}</p>}
          <div className="mt-4 flex justify-center"><Qr text={code.toUpperCase()} size={200} /></div>
          <p className="mt-2 text-sm">Show this at the front desk to check in.</p>
        </div>
      ) : (
        <div className="mt-8 rounded-3xl bg-white p-6 shadow-sm">
          <div className="text-sm text-stone-500">{d.business} · {d.branch}</div>
          <h1 className="mt-1 text-2xl font-bold tabular-nums">{d.number}</h1>
          {d.description && <p className="text-stone-600">{d.description}</p>}
          <p className={`mt-4 text-xl font-semibold ${d.status === "ready" ? "text-[#FC5E00]" : ""}`}>{d.statusLabel}</p>
          {d.status !== "cancelled" && (
            <ol className="mt-4 space-y-2">
              {STEPS.map((s, i) => {
                const reached = STEPS.indexOf(d.status) >= i;
                return <li key={s} className={`flex items-center gap-2 ${reached ? "" : "text-stone-400"}`}><span className={`h-3 w-3 rounded-full ${reached ? "bg-[#FC5E00]" : "bg-stone-300"}`} />{LABEL[s]}</li>;
              })}
            </ol>
          )}
          {d.promisedAt && d.status !== "claimed" && <p className="mt-4 text-sm">Ready by {fmt(d.promisedAt)}</p>}
          {d.balance > 0 && d.status !== "claimed" && <p className="mt-1 text-sm">Balance to pay on pick-up: <b>{peso(d.balance)}</b></p>}
          {d.branchAddress && <p className="mt-4 text-sm text-stone-500">{d.branchAddress}</p>}
          <p className="mt-2 text-sm">Bring your claim stub when you pick up.</p>
        </div>
      )}
      <p className="mt-6 text-center text-xs text-stone-500">AsensoPro by Precodes IT Solutions</p>
    </main>
  );
}

function QuoteView({ code, d, onAccepted }: { code: string; d: any; onAccepted: () => void }) {
  const [name, setName] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const accept = async () => {
    setErr(null);
    const r = await fetch(`/api/proxy/public/quotes/${encodeURIComponent(code)}/accept`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name }) });
    if (r.ok) onAccepted();
    else setErr((await r.json().catch(() => null))?.error?.message ?? "Could not accept. Try again.");
  };
  const canAccept = d.status === "sent" || d.status === "draft";
  return (
    <div className="mt-8 rounded-3xl bg-white p-6 shadow-sm">
      <div className="text-sm text-stone-500">{d.business}{d.businessContact ? ` · ${d.businessContact}` : ""}</div>
      <h1 className="mt-1 text-2xl font-bold">Quotation {d.number}</h1>
      <p className="text-stone-600">For {d.customerName}{d.validUntil ? ` · valid until ${d.validUntil}` : ""}</p>
      <ul className="mt-4 divide-y divide-stone-100 text-sm">{d.items.map((i: any, k: number) => <li key={k} className="flex justify-between gap-2 py-1"><span>{i.name} × {i.quantity}</span><span className="tabular-nums">{peso(Math.round(i.unitPrice * i.quantity))}</span></li>)}</ul>
      {d.discount > 0 && <div className="flex justify-between text-sm"><span>Discount</span><span>−{peso(d.discount)}</span></div>}
      <div className="mt-1 flex justify-between text-lg font-bold"><span>Total</span><span className="tabular-nums">{peso(d.total)}</span></div>
      {d.terms && <p className="mt-3 text-sm"><b>Terms:</b> {d.terms}</p>}
      {d.notes && <p className="mt-1 text-sm">{d.notes}</p>}
      <p className={`mt-4 font-semibold ${d.status === "accepted" ? "text-emerald-700" : "text-[#FC5E00]"}`}>{d.statusLabel}</p>
      {canAccept && (
        <div className="mt-3 space-y-2">
          <input className="w-full rounded-xl border border-stone-300 px-3 py-2" placeholder="Your name" value={name} onChange={(e) => setName(e.target.value)} />
          <button disabled={name.trim().length < 2} onClick={accept} className="w-full rounded-xl bg-[#02205F] py-3 font-semibold text-white disabled:opacity-40">Accept this quotation</button>
          {err && <p className="text-sm text-red-700">{err}</p>}
        </div>
      )}
    </div>
  );
}

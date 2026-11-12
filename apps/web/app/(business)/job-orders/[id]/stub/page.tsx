/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import { use, useEffect } from "react";
import { useApi } from "@/lib/api";
import { manilaTime, peso } from "@/lib/format";
import { Qr } from "@/components/qr";

/**
 * The claim stub: a 58 mm or 80 mm slip for a receipt printer, or A6 on a
 * normal printer. The customer keeps it; the QR opens the job at any POS.
 */
export default function Stub({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data: j } = useApi<any>(`/job-orders/${id}`);
  useEffect(() => { if (j) setTimeout(() => window.print(), 300); }, [j]);
  if (!j) return <p className="p-6 text-sm">Loading stub…</p>;
  return (
    <div className="mx-auto w-[72mm] bg-white p-3 font-mono text-[12px] leading-snug text-black print:w-full print:p-0">
      <style>{`@page { size: 80mm auto; margin: 4mm; } @media print { nav, header, aside, .no-print { display: none !important; } body { background: #fff; } }`}</style>
      <div className="text-center">
        <div className="text-[14px] font-bold">{j.business?.name}</div>
        <div>{j.business?.address}</div>
        {j.business?.contact_number && <div>{j.business.contact_number}</div>}
        <div className="my-2 border-y border-dashed border-black py-1 text-[13px] font-bold">CLAIM STUB · {j.number}</div>
      </div>
      <div>Customer: {j.customer_name}</div>
      {j.contact_number && <div>Mobile: {j.contact_number}</div>}
      <div>Received: {manilaTime(j.created_at)}</div>
      {j.promised_at && <div>Ready by: {manilaTime(j.promised_at)}</div>}
      {j.description && <div className="mt-1">Item: {j.description}</div>}
      <div className="my-1 border-t border-dashed border-black" />
      {j.items.map((i: any, k: number) => (
        <div key={k} className="flex justify-between"><span>{i.name} × {i.quantity}</span><span>{peso(Math.round(i.unitPrice * i.quantity))}</span></div>
      ))}
      <div className="my-1 border-t border-dashed border-black" />
      <div className="flex justify-between"><span>Total</span><span>{peso(j.total)}</span></div>
      <div className="flex justify-between"><span>Deposit</span><span>{peso(j.deposit_paid)}</span></div>
      <div className="flex justify-between font-bold"><span>Balance on pick-up</span><span>{peso(j.balance)}</span></div>
      <div className="mt-2 flex justify-center"><Qr text={j.code} size={150} /></div>
      <div className="text-center text-[10px]">{j.code}</div>
      <div className="mt-1 text-center text-[10px]">Check status: {j.trackUrl}</div>
      <div className="mt-2 text-center text-[10px]">Bring this stub to claim. This is not an official receipt; the official receipt is issued on payment.</div>
      <div className="mt-2 text-center text-[10px]">AsensoPro by Precodes IT Solutions</div>
      <button onClick={() => window.print()} className="no-print mt-3 w-full rounded-lg border border-black py-2 font-sans">Print again</button>
    </div>
  );
}

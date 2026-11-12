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

/** A4 quotation to print or save as PDF. The QR opens it online, where the customer can accept. */
export default function QuotePrint({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data: q } = useApi<any>(`/quotations/${id}`);
  useEffect(() => { if (q) setTimeout(() => window.print(), 300); }, [q]);
  if (!q) return <p className="p-6 text-sm">Loading quotation…</p>;
  return (
    <div className="mx-auto max-w-[190mm] bg-white p-8 text-[13px] text-black print:p-0">
      <style>{`@page { size: A4; margin: 14mm; } @media print { nav, header, aside, .no-print { display: none !important; } body { background: #fff; } }`}</style>
      <div className="flex items-start justify-between gap-6">
        <div>
          <div className="text-xl font-bold">{q.business?.name}</div>
          <div>{q.business?.address}</div>
          <div>{[q.business?.contact_number, q.business?.email].filter(Boolean).join(" · ")}</div>
        </div>
        <div className="text-right">
          <div className="text-2xl font-bold">QUOTATION</div>
          <div className="tabular-nums">{q.number}</div>
          <div>Date: {manilaTime(q.created_at).split(",").slice(0, 2).join(",")}</div>
          {q.valid_until && <div>Valid until: {q.valid_until}</div>}
        </div>
      </div>
      <div className="mt-6"><b>For:</b> {q.customer_name}{q.contact_number ? ` · ${q.contact_number}` : ""}{q.email ? ` · ${q.email}` : ""}</div>
      <table className="mt-4 w-full border-collapse">
        <thead><tr className="border-y border-black text-left"><th className="py-1">Description</th><th className="py-1 text-right">Qty</th><th className="py-1 text-right">Price</th><th className="py-1 text-right">Amount</th></tr></thead>
        <tbody>{q.items.map((i: any, k: number) => <tr key={k} className="border-b border-stone-300"><td className="py-1">{i.name}</td><td className="py-1 text-right tabular-nums">{i.quantity}</td><td className="py-1 text-right tabular-nums">{peso(i.unitPrice)}</td><td className="py-1 text-right tabular-nums">{peso(Math.round(i.unitPrice * i.quantity))}</td></tr>)}</tbody>
      </table>
      <div className="mt-2 ml-auto w-64 tabular-nums">
        <div className="flex justify-between"><span>Subtotal</span><span>{peso(q.subtotal)}</span></div>
        {q.discount > 0 && <div className="flex justify-between"><span>Discount</span><span>−{peso(q.discount)}</span></div>}
        <div className="flex justify-between border-t border-black font-bold"><span>Total</span><span>{peso(q.total)}</span></div>
      </div>
      {q.terms && <div className="mt-6"><b>Terms:</b> {q.terms}</div>}
      {q.notes && <div className="mt-1"><b>Notes:</b> {q.notes}</div>}
      <div className="mt-8 flex items-end justify-between">
        <div className="text-[11px]">This is a quotation, not an official receipt. Prices are valid until the date above.<br />Scan the QR or open {q.link} to view and accept.</div>
        <div className="text-center"><Qr text={q.code} size={110} /><div className="text-[10px]">{q.code}</div></div>
      </div>
      <div className="mt-10 grid grid-cols-2 gap-10 text-center text-[12px]"><div className="border-t border-black pt-1">Prepared by</div><div className="border-t border-black pt-1">Conforme (customer)</div></div>
      <div className="mt-6 text-center text-[10px]">AsensoPro by Precodes IT Solutions</div>
      <button onClick={() => window.print()} className="no-print mt-4 w-full rounded-lg border border-black py-2">Print again</button>
    </div>
  );
}

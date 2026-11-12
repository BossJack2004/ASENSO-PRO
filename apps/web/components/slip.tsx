/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import { useEffect, type ReactNode } from "react";
import { Qr } from "@/components/qr";

/**
 * A printable slip for 58/80 mm receipt printers: business header, title and
 * number, rows, the QR with its Asenso Code, and the AsensoPro line.
 * Prints itself once the data is in.
 */
export function Slip({ business, title, number, code, rows, link, note, ready }: {
  business?: { name: string; address?: string; contact_number?: string } | null;
  title: string;
  number: string;
  code: string;
  rows: [ReactNode, ReactNode?][];
  link?: string;
  note?: string;
  ready: boolean;
}) {
  useEffect(() => { if (ready) setTimeout(() => window.print(), 300); }, [ready]);
  return (
    <div className="mx-auto w-[72mm] bg-white p-3 font-mono text-[12px] leading-snug text-black print:w-full print:p-0">
      <style>{`@page { size: 80mm auto; margin: 4mm; } @media print { nav, header, aside, .no-print { display: none !important; } body { background: #fff; } }`}</style>
      <div className="text-center">
        <div className="text-[14px] font-bold">{business?.name}</div>
        {business?.address && <div>{business.address}</div>}
        {business?.contact_number && <div>{business.contact_number}</div>}
        <div className="my-2 border-y border-dashed border-black py-1 text-[13px] font-bold">{title.toUpperCase()} · {number}</div>
      </div>
      {rows.map(([l, v], i) => (v === undefined ? <div key={i}>{l}</div> : <div key={i} className="flex justify-between gap-2"><span>{l}</span><span className="text-right">{v}</span></div>))}
      <div className="mt-2 flex justify-center"><Qr text={code} size={150} /></div>
      <div className="text-center text-[10px]">{code}</div>
      {link && <div className="mt-1 text-center text-[10px]">{link}</div>}
      {note && <div className="mt-2 text-center text-[10px]">{note}</div>}
      <div className="mt-2 text-center text-[10px]">AsensoPro by Precodes IT Solutions</div>
      <button onClick={() => window.print()} className="no-print mt-3 w-full rounded-lg border border-black py-2 font-sans">Print again</button>
    </div>
  );
}

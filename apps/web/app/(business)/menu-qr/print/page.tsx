/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useEffect } from "react";
import { qs, useApi } from "@/lib/api";
import { useMe } from "@/components/me";
import { Qr } from "@/components/qr";

/** Table tents and counter cards: 4 per A4 page, cut along the lines. */
function PrintCards() {
  const branchId = useSearchParams().get("branchId");
  const { businessName } = useMe();
  const { data } = useApi<any[]>(branchId ? `/menu-qr${qs({ branchId })}` : null);
  useEffect(() => { if (data) setTimeout(() => window.print(), 400); }, [data]);
  if (!data) return <p className="p-6">Loading…</p>;
  return (
    <div className="grid grid-cols-2 gap-0 bg-white text-[#02205F]">
      <style>{`@page { size: A4; margin: 8mm; } @media print { nav, header, aside, .no-print { display: none !important; } }`}</style>
      {data.filter((q) => q.active).map((q) => (
        <div key={q.id} className="flex h-[138mm] flex-col items-center justify-center border border-dashed border-stone-400 p-4 text-center" style={{ breakInside: "avoid" }}>
          <div className="text-lg font-bold">{businessName ?? ""}</div>
          <div className="mt-1 text-3xl font-black">{q.table_label ? `Table ${q.table_label}` : q.label}</div>
          <div className="mt-4"><Qr text={q.url} size={210} /></div>
          <div className="mt-3 text-lg font-semibold">{q.ordering ? "Scan to see the menu and order" : "Scan to see the menu"}</div>
          {q.ordering && <div className="text-sm">Show your order code at the cashier and pay. We prepare it after payment.</div>}
          <div className="mt-3 text-[10px] text-stone-500">AsensoPro by Precodes IT Solutions</div>
        </div>
      ))}
    </div>
  );
}

export default function Page() {
  return <Suspense><PrintCards /></Suspense>;
}

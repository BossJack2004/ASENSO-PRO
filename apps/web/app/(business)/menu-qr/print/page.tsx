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

/**
 * Table tents and counter cards in the business's own colors and logo.
 * One card (?id=) prints by itself on half an A4; all cards print 2 per page.
 */
function PrintCards() {
  const params = useSearchParams();
  const branchId = params.get("branchId");
  const only = params.get("id");
  const { businessName, brand } = useMe();
  const { data } = useApi<any[]>(branchId ? `/menu-qr${qs({ branchId })}` : null);
  const cards = (data ?? []).filter((q) => q.active && !q.kiosk && (!only || q.id === only));
  useEffect(() => {
    if (data) setTimeout(() => window.print(), 500);
  }, [data]);
  if (!data) return <p className="p-6">Loading…</p>;
  if (!cards.length) return <p className="p-6">No active QR codes to print.</p>;
  const primary = brand.primary ?? "#02205F";
  const accent = brand.accent ?? "#FC5E00";
  const name = brand.displayName || businessName || "";

  return (
    <div className="bg-white">
      <style>{`@page { size: A4; margin: 10mm; } @media print { nav, header, aside, .no-print { display: none !important; } body { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }`}</style>
      <p className="no-print p-4 text-sm text-stone-600">Your printer dialog opens by itself. Cut along the dotted line.</p>
      <div className="grid grid-cols-1 gap-0">
        {cards.map((q) => (
          <div key={q.id} className="flex h-[136mm] items-stretch border border-dashed border-stone-300" style={{ breakInside: "avoid" }}>
            <div className="flex w-[42%] flex-col justify-between p-7 text-white" style={{ background: primary }}>
              <div>
                {brand.logo ? <img src={brand.logo} alt="" className="h-16 w-16 rounded-2xl bg-white object-contain p-1" /> : <div className="grid h-16 w-16 place-items-center rounded-2xl bg-white text-3xl font-black" style={{ color: primary }}>{name.slice(0, 1)}</div>}
                <div className="mt-4 text-2xl font-black leading-tight">{name}</div>
              </div>
              <div>
                <div className="text-xs uppercase tracking-widest opacity-70">{q.table_id ? "Your table" : "Order here"}</div>
                <div className="text-5xl font-black leading-none">{q.table_label ? q.table_label : q.label}</div>
              </div>
            </div>
            <div className="flex flex-1 flex-col items-center justify-center p-6 text-center" style={{ color: primary }}>
              <div className="text-2xl font-black">{q.ordering ? "Scan to order" : "Scan for the menu"}</div>
              <div className="mt-4 rounded-2xl border-4 p-2" style={{ borderColor: accent }}><Qr text={q.url} size={200} /></div>
              {q.ordering ? (
                <ol className="mt-4 space-y-1 text-left text-sm">
                  <li><b style={{ color: accent }}>1</b>&nbsp; Scan with your phone camera</li>
                  <li><b style={{ color: accent }}>2</b>&nbsp; Choose your food and drinks</li>
                  <li><b style={{ color: accent }}>3</b>&nbsp; Show your code at the counter and pay</li>
                </ol>
              ) : null}
              <div className="mt-4 text-[10px] text-stone-400">Powered by AsensoPro</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function Page() {
  return <Suspense><PrintCards /></Suspense>;
}

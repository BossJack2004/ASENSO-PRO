/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import { useApi } from "@/lib/api";
import { peso } from "@/lib/format";
import { Input, Select } from "@/components/ui";

export interface PickLine { productId: string; name: string; quantity: string; unitPrice: string }

/** Lines picked from the product list, with editable quantity and price. Used by quotations and bookings. */
export function LinePicker({ lines, setLines }: { lines: PickLine[]; setLines: (l: PickLine[]) => void }) {
  const products = useApi<any>("/products?limit=1000");
  const add = (id: string) => {
    const p = (products.data?.items ?? []).find((x: any) => x.id === id);
    if (p) setLines([...lines, { productId: p.id, name: p.name, quantity: "1", unitPrice: (p.selling_price / 100).toFixed(2) }]);
  };
  const set = (i: number, k: keyof PickLine, v: string) => setLines(lines.map((l, j) => (j === i ? { ...l, [k]: v } : l)));
  return (
    <div className="space-y-2">
      <Select value="" onChange={(e) => add(e.target.value)} aria-label="Add an item">
        <option value="">Add an item or service…</option>
        {(products.data?.items ?? []).map((p: any) => <option key={p.id} value={p.id}>{p.name} · {peso(p.selling_price)}{p.unit ? `/${p.unit}` : ""}</option>)}
      </Select>
      {lines.map((l, i) => (
        <div key={i} className="grid grid-cols-[1fr_4.5rem_6rem_auto] items-center gap-2">
          <Input value={l.name} onChange={(e) => set(i, "name", e.target.value)} aria-label="Description" />
          <Input inputMode="decimal" value={l.quantity} onChange={(e) => set(i, "quantity", e.target.value)} aria-label="Quantity" />
          <Input inputMode="decimal" value={l.unitPrice} onChange={(e) => set(i, "unitPrice", e.target.value)} aria-label="Price each" />
          <button onClick={() => setLines(lines.filter((_, j) => j !== i))} aria-label="Remove">✕</button>
        </div>
      ))}
    </div>
  );
}

export const linesTotal = (lines: PickLine[]) => lines.reduce((s, l) => s + Math.round(Math.round(Number(l.unitPrice) * 100) * (Number(l.quantity) || 0)), 0);
export const linesBody = (lines: PickLine[]) => lines.map((l) => ({ productId: l.productId, name: l.name, quantity: Number(l.quantity), unitPrice: Math.round(Number(l.unitPrice) * 100) }));

/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import { useEffect, useMemo, useState } from "react";
import { api, useApi } from "@/lib/api";
import { peso, toCentavos } from "@/lib/format";
import { Button, Card, Input, PageHeader, Select, Skeleton, useToast } from "@/components/ui";

/**
 * Today's prices: every product in one list with a big price box, for
 * markets where prices change each morning. Saves all changes at once,
 * keeps a history, and tablets get the new prices on the next sync.
 */
export default function PricesPage() {
  const toast = useToast();
  const products = useApi<{ items: any[] }>("/products?limit=500");
  const productItems = products.data?.items;
  const cats = useApi<any[]>("/categories");
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [cat, setCat] = useState("");
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [pct, setPct] = useState("");
  useEffect(() => setDraft({}), [productItems]);

  const rows = useMemo(() => (productItems ?? []).filter((p) => !p.archived_at && !p.is_ingredient && (!cat || p.category_id === cat) && (!q || p.name.toLowerCase().includes(q.toLowerCase()))), [productItems, cat, q]);
  const changes = Object.entries(draft).map(([id, v]) => ({ id, price: toCentavos(v) })).filter((c) => c.price !== null && c.price !== undefined && c.price !== (productItems ?? []).find((p) => p.id === c.id)?.selling_price);
  const bump = () => {
    const k = Number(pct);
    if (!k) return;
    const next = { ...draft };
    for (const p of rows) next[p.id] = (Math.round((p.selling_price * (1 + k / 100)) / 25) * 0.25).toFixed(2);
    setDraft(next);
  };
  const save = async () => {
    setBusy(true);
    try {
      const r = await api<{ changed: number }>("/products/prices", { method: "PUT", body: { items: changes } });
      toast(`${r.changed} price${r.changed === 1 ? "" : "s"} updated. Tablets get them on the next sync.`);
      products.reload();
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-4 pb-24">
      <PageHeader title="Today's prices" description="Change prices for the day in one go. Each change is kept in the product's price history." />
      <div className="flex flex-wrap gap-2">
        <Input className="max-w-xs" placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} />
        <Select className="max-w-xs" value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Category"><option value="">All categories</option>{(cats.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
        <div className="flex gap-2"><Input className="w-28" inputMode="decimal" placeholder="+5 or -3" value={pct} onChange={(e) => setPct(e.target.value)} aria-label="Change by percent" /><Button variant="secondary" onClick={bump} disabled={!Number(pct)}>% to all shown</Button></div>
      </div>
      <Card>
        {!products.data ? <Skeleton className="h-60" /> : (
          <ul className="divide-y divide-line">
            {rows.map((p) => {
              const v = draft[p.id] ?? (p.selling_price / 100).toFixed(2);
              const changed = draft[p.id] !== undefined && toCentavos(draft[p.id]) !== p.selling_price;
              return (
                <li key={p.id} className="flex items-center gap-3 py-2.5">
                  <div className="min-w-0 flex-1"><p className="truncate font-semibold">{p.name}</p><p className="text-xs text-slate-500">per {p.unit}{changed ? `, was ${peso(p.selling_price)}` : ""}</p></div>
                  <div className={`flex items-center rounded-xl border pl-3 ${changed ? "border-accent bg-accent/5" : "border-line"}`}>
                    <span className="text-slate-500">₱</span>
                    <input inputMode="decimal" aria-label={`${p.name} price`} className="h-12 w-28 bg-transparent px-2 text-right text-lg font-bold tabular-nums outline-none" value={v} onChange={(e) => setDraft({ ...draft, [p.id]: e.target.value })} onFocus={(e) => e.target.select()} />
                  </div>
                </li>
              );
            })}
            {!rows.length && <li className="py-6 text-center text-sm text-slate-500">No products match.</li>}
          </ul>
        )}
      </Card>
      {changes.length > 0 && (
        <div className="fixed inset-x-0 bottom-20 z-30 mx-auto flex max-w-md items-center justify-between gap-3 rounded-2xl bg-navy p-3 text-white shadow-xl md:bottom-6">
          <span className="text-sm">{changes.length} price{changes.length === 1 ? "" : "s"} changed</span>
          <div className="flex gap-2"><Button variant="secondary" onClick={() => setDraft({})}>Undo</Button><Button onClick={save} disabled={busy}>{busy ? "Saving…" : "Save prices"}</Button></div>
        </div>
      )}
    </div>
  );
}

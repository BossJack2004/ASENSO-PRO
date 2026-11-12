/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import { useState } from "react";
import { api, useApi } from "@/lib/api";
import { peso, toCentavos } from "@/lib/format";
import { useMe } from "@/components/me";
import { Button, Field, Input, useToast } from "@/components/ui";

/**
 * Packs of a product: sack, tray, case, bale. Each pack is sold at its own
 * price and takes the right number of base units out of stock; receiving a
 * pack adds base units.
 */
export function PacksCard({ productId, baseUnit }: { productId: string; baseUnit: string }) {
  const { can } = useMe();
  const canManage = can("products.manage");
  const packs = useApi<any[]>(`/products/${productId}/packs`);
  const toast = useToast();
  const [form, setForm] = useState({ unit: "", factor: "", price: "", barcode: "" });
  const add = async () => {
    try {
      const r = await api(`/products/${productId}/packs`, { body: { unit: form.unit.trim(), factor: Number(form.factor), price: toCentavos(form.price) ?? 0, barcode: form.barcode.trim() || undefined } });
      toast(`${r.name} added. Tablets get it on the next sync.`);
      setForm({ unit: "", factor: "", price: "", barcode: "" });
      packs.reload();
    } catch (e) { toast((e as Error).message, true); }
  };
  return (
    <div className="space-y-2 rounded-xl border border-stone-200 p-3">
      <b className="text-sm">Packs (sack, tray, case, bale)</b>
      <p className="text-xs text-stone-500">Sell or receive this product in a bigger unit. Stock stays in {baseUnit}.</p>
      {packs.data?.length ? <ul className="text-sm">{packs.data.map((p) => <li key={p.id}>1 {p.unit} = {p.factor} {baseUnit} · {peso(p.selling_price)}{p.barcode ? ` · ${p.barcode}` : ""}</li>)}</ul> : null}
      {canManage && (
        <>
          <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
            <Field label="Pack name"><Input placeholder="sack" value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} /></Field>
            <Field label={`How many ${baseUnit}`}><Input inputMode="decimal" placeholder="50" value={form.factor} onChange={(e) => setForm({ ...form, factor: e.target.value })} /></Field>
            <Field label="Pack price (₱)"><Input inputMode="decimal" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} /></Field>
            <Field label="Barcode (optional)"><Input value={form.barcode} onChange={(e) => setForm({ ...form, barcode: e.target.value })} /></Field>
          </div>
          <Button variant="secondary" disabled={!form.unit.trim() || !(Number(form.factor) > 0) || !toCentavos(form.price)} onClick={add}>Add pack</Button>
        </>
      )}
    </div>
  );
}

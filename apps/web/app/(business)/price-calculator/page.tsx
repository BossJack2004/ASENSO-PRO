/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import { breakdown, priceFor } from "@precodes/core";
import { useEffect, useMemo, useState } from "react";
import { api, useApi } from "@/lib/api";
import { peso, toCentavos } from "@/lib/format";
import { useMe } from "@/components/me";
import { Button, Card, Field, Input, PageHeader, Select, useToast } from "@/components/ui";
import { SERIES } from "@/components/charts";

type Mode = "margin" | "markup" | "profit";
const STORE_CHANNELS = [
  { id: "store", label: "In store, cash", fee: 0 },
  { id: "wallet", label: "GCash, Maya, card", fee: 2.5 },
  { id: "delivery", label: "GrabFood, foodpanda", fee: 30 },
];
const FREELANCE_CHANNELS = [
  { id: "direct", label: "Direct bank / InstaPay", fee: 0 },
  { id: "gateway", label: "PayPal, Wise or card", fee: 4.4 },
  { id: "platform", label: "Upwork / Fiverr fee", fee: 10 },
];

/**
 * Works out a selling price or freelance rate from direct cost and target profit,
 * with VAT and platform/payment fees, and shows monthly break-even volume.
 */
export default function PriceCalculatorPage() {
  const { can, profile } = useMe();
  const isFreelance = profile.archetype === "freelance";
  const channels = isFreelance ? FREELANCE_CHANNELS : STORE_CHANNELS;
  const toast = useToast();
  const biz = useApi<any>("/businesses/me");
  const products = useApi<{ items: any[] }>(can("products.view") || can("products.manage") ? "/products?limit=500" : null);
  const productItems = products.data?.items ?? [];
  const [parts, setParts] = useState(() =>
    isFreelance
      ? [{ name: "Subcontractor, hours or software cost", cost: "" }]
      : [{ name: "Ingredients or buying price", cost: "" }, { name: "Packaging", cost: "" }],
  );
  const [mode, setMode] = useState<Mode>("margin");
  const [target, setTarget] = useState(isFreelance ? "60" : "40");
  const [vat, setVat] = useState<boolean | null>(null);
  const [fees, setFees] = useState(() => channels.map((c) => String(c.fee)));
  useEffect(() => {
    setFees((isFreelance ? FREELANCE_CHANNELS : STORE_CHANNELS).map((c) => String(c.fee)));
  }, [isFreelance]);
  const [roundTo, setRoundTo] = useState(100);
  const [fixed, setFixed] = useState("");
  const [productId, setProductId] = useState("");
  const vatReg = vat ?? !!biz.data?.vat_registered;

  const product = productItems.find((p) => p.id === productId);
  useEffect(() => {
    if (product) setParts([{ name: product.name, cost: product.cost_price ? (product.cost_price / 100).toFixed(2) : "" }]);
  }, [productId]); // eslint-disable-line react-hooks/exhaustive-deps

  const cost = parts.reduce((s, p) => s + (toCentavos(p.cost) ?? 0), 0);
  const t = mode === "profit" ? toCentavos(target) ?? 0 : Number(target) || 0;
  const results = useMemo(() => channels.map((c, i) => ({ ...c, fee: Number(fees[i]) || 0, r: priceFor({ cost, mode, target: t, vatRegistered: vatReg, feePercent: Number(fees[i]) || 0, roundTo }) })), [channels, cost, mode, t, vatReg, fees, roundTo]);
  const main = results[0].r;
  const fixedC = toCentavos(fixed) ?? 0;
  const perMonth = main.profit > 0 && fixedC ? Math.ceil(fixedC / main.profit) : null;
  const current = product ? breakdown(product.selling_price, product.cost_price ?? cost, vatReg, 0) : null;

  const apply = async () => {
    if (!product) return;
    try {
      await api(`/products/${product.id}`, { method: "PATCH", body: { version: product.version, selling_price: main.price, cost_price: cost || undefined } });
      toast(`${product.name} now sells for ${peso(main.price)}. Tablets get it on the next sync.`);
      products.reload();
    } catch (e) {
      toast((e as Error).message);
    }
  };

  const slider = mode === "profit" ? null : { min: mode === "margin" ? 5 : 5, max: mode === "margin" ? 80 : 300 };
  const parts4 = [
    { k: "Cost", v: main.cost, c: "#94A3B8" },
    { k: "Fees", v: main.fees, c: SERIES.other },
    { k: "VAT", v: main.vat, c: SERIES.expenses },
    { k: "Profit", v: Math.max(0, main.profit), c: SERIES.profit },
  ].filter((x) => x.v > 0);

  return (
    <div className="space-y-5">
      <PageHeader title={profile.nav.priceCalculator} description={isFreelance ? "Work out your project or retainer rate after PayPal, Wise, Upwork fees, and VAT." : "Type what one item costs you and the profit you want. The price includes VAT and delivery app commission when they apply."} />
      <div className="grid gap-4 lg:grid-cols-[1fr_1.1fr]">
        <Card title={isFreelance ? "Direct project or service cost" : "What it costs you"}>
          <div className="space-y-3">
            {productItems.length > 0 && (
              <Field label={`Start from a ${profile.terms.itemSingular.toLowerCase()} (optional)`}>
                <Select value={productId} onChange={(e) => setProductId(e.target.value)}>
                  <option value="">None</option>
                  {productItems.filter((p) => !p.is_ingredient).map((p) => <option key={p.id} value={p.id}>{p.name} ({peso(p.selling_price)})</option>)}
                </Select>
              </Field>
            )}
            {parts.map((p, i) => (
              <div key={i} className="flex items-end gap-2">
                <div className="min-w-0 flex-1"><Field label={i === 0 ? "Item" : " "}><Input value={p.name} onChange={(e) => setParts(parts.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} /></Field></div>
                <div className="w-28"><Field label={i === 0 ? "Cost (₱)" : " "}><Input inputMode="decimal" value={p.cost} onChange={(e) => setParts(parts.map((x, j) => (j === i ? { ...x, cost: e.target.value } : x)))} placeholder="0.00" /></Field></div>
                {parts.length > 1 && <Button variant="ghost" aria-label={`Remove ${p.name}`} onClick={() => setParts(parts.filter((_, j) => j !== i))}>✕</Button>}
              </div>
            ))}
            <Button variant="secondary" onClick={() => setParts([...parts, { name: "", cost: "" }])}>Add a cost</Button>
            <p className="text-sm text-slate-600">Cost of one item: <b className="tabular-nums text-slate-900">{peso(cost)}</b></p>
          </div>
        </Card>

        <Card title="The profit you want">
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-1 rounded-xl bg-page p-1" role="radiogroup" aria-label="How to set profit">
              {([["margin", "Margin %"], ["markup", "Markup %"], ["profit", "₱ per item"]] as [Mode, string][]).map(([m, l]) => (
                <button key={m} role="radio" aria-checked={mode === m} onClick={() => { setMode(m); setTarget(m === "profit" ? "20" : m === "markup" ? "60" : "40"); }} className={`min-h-10 rounded-lg text-sm font-semibold ${mode === m ? "bg-white text-navy shadow-sm" : "text-slate-600"}`}>{l}</button>
              ))}
            </div>
            <Field label={mode === "margin" ? "Margin: profit out of the price" : mode === "markup" ? "Markup: profit on top of cost" : "Profit per item (₱)"}>
              <div className="flex items-center gap-3">
                {slider && <input type="range" min={slider.min} max={slider.max} value={Number(target) || 0} onChange={(e) => setTarget(e.target.value)} className="flex-1 accent-[var(--color-navy)]" aria-label="Target" />}
                <Input inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} className="w-24 text-right" />
              </div>
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="VAT-registered">
                <Select value={vatReg ? "yes" : "no"} onChange={(e) => setVat(e.target.value === "yes")}><option value="no">No, non-VAT</option><option value="yes">Yes, add 12%</option></Select>
              </Field>
              <Field label="Round the price up to">
                <Select value={roundTo} onChange={(e) => setRoundTo(Number(e.target.value))}><option value={1}>Exact centavo</option><option value={100}>Whole peso</option><option value={500}>Nearest ₱5</option><option value={1000}>Nearest ₱10</option></Select>
              </Field>
            </div>
          </div>
        </Card>
      </div>

      <Card title={isFreelance ? "Your client rate" : "Your price"}>
        <div className="grid gap-5 lg:grid-cols-[1fr_1.2fr]">
          <div>
            <p className="text-sm text-slate-600">{isFreelance ? "Direct bank / InstaPay" : "In store"}</p>
            <p className="text-5xl font-bold tracking-tight text-navy tabular-nums">{peso(main.price)}</p>
            <p className="mt-1 text-sm text-slate-600">You keep <b className="text-slate-900 tabular-nums">{peso(main.profit)}</b> per {profile.terms.itemSingular.toLowerCase()}, {main.margin.toFixed(1)}% margin, {main.markup.toFixed(0)}% markup.</p>
            {/* Where each peso of the price goes. */}
            <div className="mt-4 flex h-4 overflow-hidden rounded-full bg-page" role="img" aria-label={parts4.map((p) => `${p.k} ${peso(p.v)}`).join(", ")}>
              {parts4.map((p) => <div key={p.k} className="h-full transition-[width] duration-500 ease-out [&:not(:last-child)]:mr-[2px]" style={{ width: `${(p.v / Math.max(1, main.price)) * 100}%`, background: p.c }} />)}
            </div>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">{parts4.map((p) => <span key={p.k} className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: p.c }} />{p.k} <b className="tabular-nums text-slate-900">{peso(p.v)}</b></span>)}</div>
            {current && (
              <div className="mt-4 rounded-2xl bg-page p-3 text-sm">
                <p>Now {peso(product.selling_price)}: you keep <b className="tabular-nums">{peso(current.profit)}</b> ({current.margin.toFixed(1)}%).</p>
                {can("products.manage") && main.price !== product.selling_price && <Button className="mt-2" onClick={apply}>Use {peso(main.price)} for {product.name}</Button>}
              </div>
            )}
          </div>
          <div className="space-y-2">
            <p className="text-sm font-semibold text-navy">By where you sell</p>
            {results.map((c, i) => (
              <div key={c.id} className="flex items-center gap-3 rounded-2xl border border-line p-3">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-slate-900">{c.label}</p>
                  <label className="mt-0.5 flex items-center gap-1 text-xs text-slate-500">Fee <input inputMode="decimal" value={fees[i]} onChange={(e) => setFees(fees.map((f, j) => (j === i ? e.target.value : f)))} className="w-12 rounded border border-line px-1 py-0.5 text-right" aria-label={`${c.label} fee percent`} />%</label>
                </div>
                <div className="text-right">
                  <p className="text-lg font-bold tabular-nums text-navy">{peso(c.r.price)}</p>
                  <p className="text-xs text-slate-500 tabular-nums">keep {peso(c.r.profit)}</p>
                </div>
              </div>
            ))}
            <p className="text-xs text-slate-500">{isFreelance ? "Gateways and freelance platforms deduct a percentage of the gross invoice, so quote higher there to keep the same net pay." : "Delivery apps charge a commission on the menu price, so the delivery price has to be higher for the same profit."}</p>
          </div>
        </div>
      </Card>

      <Card title={isFreelance ? "Monthly target" : "How many to sell"}>
        <div className="grid gap-4 sm:grid-cols-[1fr_1.4fr] sm:items-end">
          <Field label="Monthly fixed costs (₱)" hint={isFreelance ? "Internet, tools, workspace, health & SSS" : "Rent, salaries, electricity, internet"}><Input inputMode="decimal" value={fixed} onChange={(e) => setFixed(e.target.value)} placeholder="0.00" /></Field>
          <div className="rounded-2xl bg-page p-4">
            {perMonth ? (
              <p className="text-sm text-slate-700">Sell <b className="text-2xl tabular-nums text-navy">{perMonth.toLocaleString("en-PH")}</b> a month, about <b className="tabular-nums text-slate-900">{Math.ceil(perMonth / 30).toLocaleString("en-PH")}</b> a day, at {peso(main.price)} to cover {peso(fixedC)}. Every one after that is profit.</p>
            ) : (
              <p className="text-sm text-slate-600">{main.profit <= 0 ? "At this price you lose money on every item. Raise the target." : "Type your monthly fixed costs to see how many you need to sell to break even."}</p>
            )}
          </div>
        </div>
      </Card>
    </div>
  );
}

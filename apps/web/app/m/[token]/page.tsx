/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import { use, useEffect, useMemo, useState } from "react";
import { Qr } from "@/components/qr";
import { Barcode } from "@/components/barcode";

const peso = (c: number) => `₱${(c / 100).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

interface Line { key: string; productId: string; name: string; variantId?: string; modifierIds: string[]; unit: number; quantity: number }

/**
 * The customer's menu, opened from a QR at the counter or on a table. Orders
 * are paid at the cashier before anything is made.
 */
export default function Menu({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const [m, setM] = useState<any>(null);
  const [missing, setMissing] = useState(false);
  const [cat, setCat] = useState<string>("All");
  const [cart, setCart] = useState<Line[]>([]);
  const [pick, setPick] = useState<any>(null);
  const [variant, setVariant] = useState<string | undefined>();
  const [mods, setMods] = useState<string[]>([]);
  const [showCart, setShowCart] = useState(false);
  const [name, setName] = useState("");
  const [orderType, setOrderType] = useState<"dine_in" | "takeout">("dine_in");
  const [order, setOrder] = useState<any>(null);
  const [state, setState] = useState<string>("pending");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const store = `ap-menu-order:${token}`;

  useEffect(() => {
    fetch(`/api/proxy/public/menu/${token}`).then(async (r) => (r.ok ? setM(await r.json()) : setMissing(true))).catch(() => setMissing(true));
    try { const saved = localStorage.getItem(store); if (saved) setOrder(JSON.parse(saved)); } catch { /* private mode */ }
  }, [token]); // eslint-disable-line react-hooks/exhaustive-deps

  // While the order waits, check every few seconds whether the cashier has confirmed it.
  useEffect(() => {
    if (!order) return;
    let stop = false;
    const tick = async () => {
      const r = await fetch(`/api/proxy/public/menu-orders/${order.code}`).catch(() => null);
      if (r?.ok) {
        const d = await r.json();
        setState(d.state);
        if (d.state !== "pending") { try { localStorage.removeItem(store); } catch { /* */ } return; }
      }
      if (!stop) setTimeout(tick, 5000);
    };
    void tick();
    return () => { stop = true; };
  }, [order]); // eslint-disable-line react-hooks/exhaustive-deps

  const cats = useMemo(() => ["All", ...new Set<string>((m?.products ?? []).map((p: any) => p.category ?? "Others"))], [m]);
  const shown = (m?.products ?? []).filter((p: any) => cat === "All" || (p.category ?? "Others") === cat);
  const total = cart.reduce((s, l) => s + l.unit * l.quantity, 0);
  const count = cart.reduce((s, l) => s + l.quantity, 0);
  const brand = m?.brand?.primary ?? "#02205F";
  const accent = m?.brand?.accent ?? "#FC5E00";

  const open = (p: any) => {
    if (!p.variants.length && !p.modifiers.length) return add(p, undefined, []);
    setPick(p); setVariant(p.variants[0]?.id); setMods([]);
  };
  const add = (p: any, vId: string | undefined, mIds: string[]) => {
    const v = p.variants.find((x: any) => x.id === vId);
    const unit = p.price + (v?.price_delta ?? 0) + p.modifiers.filter((x: any) => mIds.includes(x.id)).reduce((s: number, x: any) => s + x.price_delta, 0);
    const key = `${p.id}|${vId ?? ""}|${[...mIds].sort().join(",")}`;
    const label = [v?.name, ...p.modifiers.filter((x: any) => mIds.includes(x.id)).map((x: any) => x.name)].filter(Boolean).join(", ");
    setCart((c) => c.some((l) => l.key === key) ? c.map((l) => (l.key === key ? { ...l, quantity: l.quantity + 1 } : l)) : [...c, { key, productId: p.id, name: label ? `${p.name} (${label})` : p.name, variantId: vId, modifierIds: mIds, unit, quantity: 1 }]);
    setPick(null);
  };
  const place = async () => {
    setErr(null); setBusy(true);
    try {
      const r = await fetch(`/api/proxy/public/menu/${token}/orders`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: name.trim() || undefined, orderType: m.table ? undefined : orderType, items: cart.map((l) => ({ productId: l.productId, variantId: l.variantId, modifierIds: l.modifierIds, quantity: l.quantity })) }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d?.error?.message ?? "Could not send the order");
      setOrder(d); setState("pending"); setCart([]); setShowCart(false);
      try { localStorage.setItem(store, JSON.stringify(d)); } catch { /* */ }
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };

  if (missing) return <main className="grid min-h-screen place-items-center bg-[#F2F4F8] p-6 text-center text-[#02205F]"><p>This menu QR is no longer active. Please ask the staff.</p></main>;
  if (!m) return <main className="grid min-h-screen place-items-center bg-[#F2F4F8]"><p>Loading menu…</p></main>;

  if (order) {
    return (
      <main className="min-h-screen bg-[#F2F4F8] p-5 text-[#02205F]">
        <div className="mx-auto max-w-sm rounded-3xl bg-white p-6 text-center shadow-sm">
          <div className="text-sm text-stone-500">{m.business}{m.table ? ` · ${m.table}` : ""}</div>
          {state === "paid" ? (
            <>
              <p className="mt-4 text-2xl font-bold text-emerald-700">Paid. Your order is being prepared.</p>
              <p className="mt-2 text-sm">{order.number}{order.table ? ` · ${order.table}` : ""}</p>
              <button onClick={() => setOrder(null)} className="mt-6 w-full rounded-xl border border-stone-300 py-3">Order more</button>
            </>
          ) : state === "pending" ? (
            <>
              <p className="mt-2 text-lg font-bold">Show this to the cashier and pay</p>
              <p className="text-sm text-stone-600">Your order is made after payment.</p>
              <div className="mt-4 flex justify-center"><Qr text={order.code} size={220} /></div>
              <Barcode text={order.code} className="mx-auto mt-3 h-16 w-full max-w-[300px]" />
              <p className="mt-3 text-sm text-stone-500">Or tell the cashier this number</p>
              <p className="text-4xl font-bold tracking-wider tabular-nums">{order.number.replace("OR-", "")}</p>
              <p className="mt-3 text-lg font-semibold tabular-nums">{peso(order.total)}</p>
              <ul className="mt-3 text-left text-sm">{order.items.map((i: any, k: number) => <li key={k} className="flex justify-between"><span>{i.quantity} × {i.name}</span></li>)}</ul>
              <p className="mt-4 text-xs text-stone-500">Unpaid orders are cancelled after an hour.</p>
            </>
          ) : (
            <>
              <p className="mt-4 text-xl font-bold">This order was {state}.</p>
              <button onClick={() => setOrder(null)} className="mt-6 w-full rounded-xl bg-[#02205F] py-3 text-white">Back to the menu</button>
            </>
          )}
        </div>
        <p className="mt-6 text-center text-xs text-stone-500">Powered by AsensoPro</p>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#F2F4F8] pb-28 text-[#02205F]">
      <header className="sticky top-0 z-10 bg-white/95 px-4 pt-4 pb-2 shadow-sm backdrop-blur">
        <div className="flex items-center gap-3">
          {m.brand?.logo && <img src={m.brand.logo} alt="" className="h-10 w-10 rounded-full object-cover" />}
          <div className="min-w-0"><h1 className="truncate text-lg font-bold" style={{ color: brand }}>{m.business}</h1><p className="text-xs text-stone-500">{m.table ?? m.branch}</p></div>
        </div>
        <nav className="-mx-4 mt-3 flex gap-2 overflow-x-auto px-4 pb-1">{cats.map((c) => <button key={c} onClick={() => setCat(c)} className="shrink-0 rounded-full px-3 py-1.5 text-sm" style={cat === c ? { background: brand, color: "#fff" } : { border: "1px solid #D5DBE6" }}>{c}</button>)}</nav>
      </header>
      {!m.ordering && <p className="m-4 rounded-xl bg-amber-50 p-3 text-sm">This menu is for viewing. Please order at the counter.</p>}
      <ul className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-3">
        {shown.map((p: any) => (
          <li key={p.id} className="overflow-hidden rounded-2xl bg-white shadow-sm">
            <button disabled={!m.ordering} onClick={() => open(p)} className="block w-full text-left">
              {p.image_id ? <img src={`/api/proxy/public/menu/${token}/images/${p.image_id}`} alt="" loading="lazy" className="aspect-square w-full object-cover" /> : <div className="grid aspect-square w-full place-items-center text-3xl font-bold" style={{ background: "#F2F4F8", color: accent }}>{p.name.slice(0, 1)}</div>}
              <div className="p-2"><div className="line-clamp-2 text-sm font-semibold">{p.name}</div><div className="text-sm tabular-nums" style={{ color: accent }}>{peso(p.price)}</div></div>
            </button>
          </li>
        ))}
      </ul>

      {count > 0 && (
        <button onClick={() => setShowCart(true)} className="fixed inset-x-4 bottom-4 z-20 flex items-center justify-between rounded-2xl px-5 py-4 font-semibold text-white shadow-lg" style={{ background: brand }}>
          <span>{count} item{count === 1 ? "" : "s"}</span><span className="tabular-nums">{peso(total)} · View order</span>
        </button>
      )}

      {pick && (
        <div className="fixed inset-0 z-30 flex items-end bg-black/40" onClick={() => setPick(null)}>
          <div className="max-h-[85vh] w-full overflow-y-auto rounded-t-3xl bg-white p-5" onClick={(e) => e.stopPropagation()}>
            <h2 className="text-lg font-bold">{pick.name}</h2>
            {pick.variants.length > 0 && <div className="mt-3"><p className="text-sm font-semibold">Size</p>{pick.variants.map((v: any) => <label key={v.id} className="flex items-center justify-between py-2"><span><input type="radio" checked={variant === v.id} onChange={() => setVariant(v.id)} className="mr-2" />{v.name}</span><span className="tabular-nums">{v.price_delta ? `+${peso(v.price_delta)}` : ""}</span></label>)}</div>}
            {[...new Set<string>(pick.modifiers.map((x: any) => x.group_name))].map((g) => (
              <div key={g} className="mt-3"><p className="text-sm font-semibold">{g}</p>{pick.modifiers.filter((x: any) => x.group_name === g).map((x: any) => <label key={x.id} className="flex items-center justify-between py-2"><span><input type="checkbox" checked={mods.includes(x.id)} onChange={(e) => setMods(e.target.checked ? [...mods, x.id] : mods.filter((y) => y !== x.id))} className="mr-2" />{x.name}</span><span className="tabular-nums">{x.price_delta ? `+${peso(x.price_delta)}` : ""}</span></label>)}</div>
            ))}
            <button onClick={() => add(pick, variant, mods)} className="mt-4 w-full rounded-xl py-3 font-semibold text-white" style={{ background: brand }}>Add</button>
          </div>
        </div>
      )}

      {showCart && (
        <div className="fixed inset-0 z-30 flex items-end bg-black/40" onClick={() => setShowCart(false)}>
          <div className="max-h-[90vh] w-full overflow-y-auto rounded-t-3xl bg-white p-5" onClick={(e) => e.stopPropagation()}>
            <h2 className="text-lg font-bold">Your order{m.table ? ` · ${m.table}` : ""}</h2>
            <ul className="mt-3 divide-y divide-stone-100">
              {cart.map((l) => (
                <li key={l.key} className="flex items-center gap-2 py-2">
                  <span className="flex-1 text-sm">{l.name}</span>
                  <button aria-label="Less" className="h-8 w-8 rounded-full border" onClick={() => setCart(cart.flatMap((x) => (x.key === l.key ? (x.quantity > 1 ? [{ ...x, quantity: x.quantity - 1 }] : []) : [x])))}>−</button>
                  <span className="w-6 text-center tabular-nums">{l.quantity}</span>
                  <button aria-label="More" className="h-8 w-8 rounded-full border" onClick={() => setCart(cart.map((x) => (x.key === l.key ? { ...x, quantity: x.quantity + 1 } : x)))}>+</button>
                  <span className="w-20 text-right text-sm tabular-nums">{peso(l.unit * l.quantity)}</span>
                </li>
              ))}
            </ul>
            {!m.table && (
              <div className="mt-3 grid grid-cols-2 gap-2" role="radiogroup" aria-label="Dine in or take out">
                {([["dine_in", "Dine in"], ["takeout", "Take out"]] as const).map(([t, l]) => <button key={t} role="radio" aria-checked={orderType === t} onClick={() => setOrderType(t)} className="rounded-xl border-2 py-3 font-semibold" style={orderType === t ? { borderColor: brand, color: brand } : { borderColor: "#E5E7EB" }}>{l}</button>)}
              </div>
            )}
            <input className="mt-3 w-full rounded-xl border border-stone-300 px-3 py-2" placeholder="Your name (optional)" value={name} onChange={(e) => setName(e.target.value)} />
            <div className="mt-3 flex justify-between text-lg font-bold"><span>Total</span><span className="tabular-nums">{peso(total)}</span></div>
            <p className="mt-1 text-xs text-stone-500">You pay at the cashier. Your order is made after payment.</p>
            {err && <p className="mt-2 text-sm text-red-700">{err}</p>}
            <button disabled={busy} onClick={place} className="mt-3 w-full rounded-xl py-3 font-semibold text-white disabled:opacity-50" style={{ background: accent }}>{busy ? "Sending…" : "Get my order code"}</button>
          </div>
        </div>
      )}
      <p className="pb-4 text-center text-xs text-stone-500">Powered by AsensoPro</p>
    </main>
  );
}

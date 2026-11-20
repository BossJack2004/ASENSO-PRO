/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import { use, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Qr } from "@/components/qr";

const peso = (c: number) => `₱${(c / 100).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

interface Line { key: string; productId: string; name: string; variantId?: string; modifierIds: string[]; unit: number; quantity: number }
type Step = "welcome" | "menu" | "done";

/** Back to the start screen after this long with nobody touching it. */
const IDLE_MS = 90_000;
/** The order code stays on screen this long for the customer to photograph. */
const DONE_MS = 60_000;

/**
 * Self-order kiosk on the business's own touch screen, TV or tablet. The
 * customer picks dine-in or takeout, chooses from the menu, and gets a QR
 * code. The cashier scans it: the whole order is in the cart, ready to pay.
 * Nothing is made until it is paid.
 */
export default function Kiosk({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const [m, setM] = useState<any>(null);
  const [missing, setMissing] = useState(false);
  const [step, setStep] = useState<Step>("welcome");
  const [orderType, setOrderType] = useState<"dine_in" | "takeout">("dine_in");
  const [cat, setCat] = useState("All");
  const [cart, setCart] = useState<Line[]>([]);
  const [pick, setPick] = useState<any>(null);
  const [variant, setVariant] = useState<string | undefined>();
  const [mods, setMods] = useState<string[]>([]);
  const [order, setOrder] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [left, setLeft] = useState(0);
  const lastTouch = useRef(Date.now());

  const load = useCallback(() => {
    fetch(`/api/proxy/public/menu/${token}`).then(async (r) => (r.ok ? setM(await r.json()) : setMissing(true))).catch(() => setMissing(true));
  }, [token]);
  useEffect(load, [load]);

  const reset = useCallback(() => {
    setStep("welcome");
    setCart([]);
    setPick(null);
    setOrder(null);
    setErr(null);
    setCat("All");
    load(); // prices and sold-out items change during the day
  }, [load]);

  // Anyone walking away mid-order leaves a clean screen for the next customer.
  useEffect(() => {
    const touch = () => (lastTouch.current = Date.now());
    window.addEventListener("pointerdown", touch);
    const t = window.setInterval(() => {
      if (step === "menu" && Date.now() - lastTouch.current > IDLE_MS) reset();
    }, 5000);
    return () => {
      window.removeEventListener("pointerdown", touch);
      window.clearInterval(t);
    };
  }, [step, reset]);

  // The finished screen counts down, then starts over.
  useEffect(() => {
    if (step !== "done") return;
    const end = Date.now() + DONE_MS;
    setLeft(Math.ceil(DONE_MS / 1000));
    const t = window.setInterval(() => {
      const s = Math.ceil((end - Date.now()) / 1000);
      if (s <= 0) reset();
      else setLeft(s);
    }, 1000);
    return () => window.clearInterval(t);
  }, [step, reset]);

  const cats = useMemo(() => ["All", ...new Set<string>((m?.products ?? []).map((p: any) => p.category ?? "Others"))], [m]);
  const shown = (m?.products ?? []).filter((p: any) => cat === "All" || (p.category ?? "Others") === cat);
  const total = cart.reduce((s, l) => s + l.unit * l.quantity, 0);
  const count = cart.reduce((s, l) => s + l.quantity, 0);
  const brand = m?.brand?.primary ?? "#02205F";
  const accent = m?.brand?.accent ?? "#FC5E00";

  const open = (p: any) => {
    if (!p.variants.length && !p.modifiers.length) return add(p, undefined, []);
    setPick(p);
    setVariant(p.variants[0]?.id);
    setMods([]);
  };
  const add = (p: any, vId: string | undefined, mIds: string[]) => {
    const v = p.variants.find((x: any) => x.id === vId);
    const unit = p.price + (v?.price_delta ?? 0) + p.modifiers.filter((x: any) => mIds.includes(x.id)).reduce((s: number, x: any) => s + x.price_delta, 0);
    const key = `${p.id}|${vId ?? ""}|${[...mIds].sort().join(",")}`;
    const label = [v?.name, ...p.modifiers.filter((x: any) => mIds.includes(x.id)).map((x: any) => x.name)].filter(Boolean).join(", ");
    setCart((c) => (c.some((l) => l.key === key) ? c.map((l) => (l.key === key ? { ...l, quantity: l.quantity + 1 } : l)) : [...c, { key, productId: p.id, name: label ? `${p.name} (${label})` : p.name, variantId: vId, modifierIds: mIds, unit, quantity: 1 }]));
    setPick(null);
  };
  const change = (key: string, d: number) => setCart((c) => c.flatMap((l) => (l.key !== key ? [l] : l.quantity + d <= 0 ? [] : [{ ...l, quantity: l.quantity + d }])));

  const place = async () => {
    setErr(null);
    setBusy(true);
    try {
      const r = await fetch(`/api/proxy/public/menu/${token}/orders`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ orderType, items: cart.map((l) => ({ productId: l.productId, variantId: l.variantId, modifierIds: l.modifierIds, quantity: l.quantity })) }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d?.error?.message ?? "Could not send the order");
      setOrder(d);
      setStep("done");
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const powered = <p className="text-xs opacity-70">Powered by AsensoPro</p>;

  if (missing) return <main className="grid min-h-screen place-items-center bg-[#F2F4F8] p-6 text-center text-[#02205F]"><p className="text-xl">This kiosk is switched off. Please order at the counter.</p></main>;
  if (!m) return <main className="grid min-h-screen place-items-center bg-[#F2F4F8] text-[#02205F]"><p className="text-xl">Loading the menu…</p></main>;

  // 1. Start: the business, and dine-in or takeout.
  if (step === "welcome") {
    return (
      <main className="flex min-h-screen select-none flex-col items-center justify-between p-8 text-center text-white" style={{ background: brand }}>
        <div />
        <div className="flex flex-col items-center">
          {m.brand?.logo ? <img src={m.brand.logo} alt="" className="h-28 w-28 rounded-3xl bg-white object-contain p-2 md:h-36 md:w-36" /> : <div className="grid h-28 w-28 place-items-center rounded-3xl bg-white text-5xl font-black md:h-36 md:w-36" style={{ color: brand }}>{m.business.slice(0, 1)}</div>}
          <h1 className="mt-6 text-4xl font-black tracking-tight md:text-6xl">{m.business}</h1>
          <p className="mt-3 text-xl opacity-80 md:text-2xl">Order here, then pay at the counter</p>
          <div className="mt-12 grid w-full max-w-2xl grid-cols-1 gap-5 sm:grid-cols-2">
            {([["dine_in", "Dine in", "Eat here"], ["takeout", "Take out", "To go"]] as const).map(([t, title, sub]) => (
              <button key={t} onClick={() => { setOrderType(t); setStep("menu"); lastTouch.current = Date.now(); }} className="rounded-3xl bg-white px-6 py-10 text-left transition active:scale-[0.97]" style={{ color: brand }}>
                <span className="block text-4xl font-black md:text-5xl">{title}</span>
                <span className="mt-2 block text-lg text-stone-500">{sub}</span>
              </button>
            ))}
          </div>
        </div>
        {powered}
      </main>
    );
  }

  // 3. Done: the QR the cashier scans.
  if (step === "done" && order) {
    return (
      <main className="flex min-h-screen select-none flex-col items-center justify-between bg-[#F2F4F8] p-8 text-center text-[#02205F]">
        <p className="text-lg font-semibold" style={{ color: brand }}>{m.business}</p>
        <div className="w-full max-w-xl rounded-[32px] bg-white p-8 shadow-sm md:p-10">
          <p className="text-2xl font-black md:text-3xl">Show this at the counter and pay</p>
          <p className="mt-2 text-stone-500">We start your order once it is paid. Take a photo if you like.</p>
          <div className="mt-6 flex justify-center"><Qr text={order.code} size={280} /></div>
          <p className="mt-6 text-sm uppercase tracking-widest text-stone-500">Order number</p>
          <p className="text-6xl font-black tabular-nums md:text-7xl" style={{ color: accent }}>{order.number.replace("OR-", "")}</p>
          <div className="mt-4 flex items-center justify-center gap-3 text-lg">
            <span className="rounded-full px-4 py-1 font-semibold text-white" style={{ background: brand }}>{orderType === "dine_in" ? "Dine in" : "Take out"}</span>
            <span className="font-bold tabular-nums">{peso(order.total)}</span>
          </div>
        </div>
        <div className="flex flex-col items-center gap-3">
          <button onClick={reset} className="rounded-2xl px-8 py-4 text-lg font-bold text-white" style={{ background: brand }}>Start a new order</button>
          <p className="text-sm text-stone-500">This screen clears in {left} s</p>
          {powered}
        </div>
      </main>
    );
  }

  // 2. Menu and order.
  const cartPanel = (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-black">Your order</h2>
        <button onClick={() => setOrderType(orderType === "dine_in" ? "takeout" : "dine_in")} className="rounded-full px-4 py-1.5 text-sm font-bold text-white" style={{ background: brand }}>{orderType === "dine_in" ? "Dine in" : "Take out"} · change</button>
      </div>
      {cart.length === 0 ? (
        <p className="mt-10 text-center text-lg text-stone-500">Tap an item to add it.</p>
      ) : (
        <ul className="mt-4 flex-1 divide-y divide-stone-100 overflow-y-auto">
          {cart.map((l) => (
            <li key={l.key} className="flex items-center gap-3 py-3">
              <span className="flex-1 text-lg leading-tight">{l.name}</span>
              <button aria-label={`One less ${l.name}`} onClick={() => change(l.key, -1)} className="h-12 w-12 rounded-2xl border-2 border-stone-200 text-2xl font-bold">−</button>
              <span className="w-8 text-center text-xl font-bold tabular-nums">{l.quantity}</span>
              <button aria-label={`One more ${l.name}`} onClick={() => change(l.key, 1)} className="h-12 w-12 rounded-2xl border-2 border-stone-200 text-2xl font-bold">+</button>
              <span className="w-24 text-right text-lg font-semibold tabular-nums">{peso(l.unit * l.quantity)}</span>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-4 border-t border-stone-200 pt-4">
        <div className="flex items-baseline justify-between"><span className="text-xl font-semibold">Total</span><span className="text-3xl font-black tabular-nums">{peso(total)}</span></div>
        {err && <p className="mt-2 text-red-700">{err}</p>}
        <button disabled={!count || busy} onClick={place} className="mt-4 w-full rounded-2xl py-5 text-xl font-black text-white transition active:scale-[0.98] disabled:opacity-40" style={{ background: accent }}>{busy ? "Sending…" : "Done, get my order code"}</button>
        <button onClick={reset} className="mt-2 w-full py-3 text-stone-500">Cancel order</button>
      </div>
    </div>
  );

  return (
    <main className="flex h-screen select-none flex-col bg-[#F2F4F8] text-[#02205F] lg:flex-row">
      <section className="flex min-h-0 flex-1 flex-col">
        <header className="flex items-center gap-4 px-6 pt-5" style={{ color: brand }}>
          {m.brand?.logo && <img src={m.brand.logo} alt="" className="h-12 w-12 rounded-xl bg-white object-contain" />}
          <h1 className="truncate text-2xl font-black">{m.business}</h1>
        </header>
        <nav className="flex gap-3 overflow-x-auto px-6 py-4">
          {cats.map((c) => <button key={c} onClick={() => setCat(c)} className="shrink-0 rounded-full px-6 py-3 text-lg font-bold" style={cat === c ? { background: brand, color: "#fff" } : { background: "#fff", color: brand }}>{c}</button>)}
        </nav>
        <ul className="grid flex-1 auto-rows-max grid-cols-2 gap-4 overflow-y-auto px-6 pb-6 sm:grid-cols-3 xl:grid-cols-4">
          {shown.map((p: any) => (
            <li key={p.id}>
              <button onClick={() => open(p)} className="block w-full overflow-hidden rounded-3xl bg-white text-left transition active:scale-[0.97]">
                {p.image_id ? <img src={`/api/proxy/public/menu/${token}/images/${p.image_id}`} alt="" loading="lazy" className="aspect-[4/3] w-full object-cover" /> : <div className="grid aspect-[4/3] w-full place-items-center text-5xl font-black" style={{ background: "#EEF1F6", color: brand }}>{p.name.slice(0, 1)}</div>}
                <div className="p-4"><div className="line-clamp-2 text-lg font-bold leading-tight">{p.name}</div><div className="mt-1 text-lg font-semibold tabular-nums" style={{ color: accent }}>{peso(p.price)}</div></div>
              </button>
            </li>
          ))}
        </ul>
      </section>
      <aside className="max-h-[45vh] shrink-0 bg-white p-6 lg:max-h-none lg:w-[420px]">{cartPanel}</aside>

      {pick && (
        <div className="fixed inset-0 z-30 grid place-items-center bg-black/50 p-6" onClick={() => setPick(null)}>
          <div className="max-h-[85vh] w-full max-w-xl overflow-y-auto rounded-[28px] bg-white p-8" onClick={(e) => e.stopPropagation()}>
            <h2 className="text-3xl font-black">{pick.name}</h2>
            {pick.variants.length > 0 && (
              <div className="mt-5">
                <p className="text-lg font-bold">Size</p>
                <div className="mt-2 grid grid-cols-2 gap-3">{pick.variants.map((v: any) => <button key={v.id} onClick={() => setVariant(v.id)} className="rounded-2xl border-2 p-4 text-left text-lg" style={variant === v.id ? { borderColor: brand, background: "#EEF1F6" } : { borderColor: "#E5E7EB" }}><b>{v.name}</b>{v.price_delta ? <span className="block text-base text-stone-500">+{peso(v.price_delta)}</span> : null}</button>)}</div>
              </div>
            )}
            {[...new Set<string>(pick.modifiers.map((x: any) => x.group_name))].map((g) => (
              <div key={g} className="mt-5">
                <p className="text-lg font-bold">{g}</p>
                <div className="mt-2 grid grid-cols-2 gap-3">{pick.modifiers.filter((x: any) => x.group_name === g).map((x: any) => { const on = mods.includes(x.id); return <button key={x.id} onClick={() => setMods(on ? mods.filter((y) => y !== x.id) : [...mods, x.id])} className="rounded-2xl border-2 p-4 text-left text-lg" style={on ? { borderColor: brand, background: "#EEF1F6" } : { borderColor: "#E5E7EB" }}><b>{x.name}</b>{x.price_delta ? <span className="block text-base text-stone-500">+{peso(x.price_delta)}</span> : null}</button>; })}</div>
              </div>
            ))}
            <div className="mt-6 grid grid-cols-2 gap-3">
              <button onClick={() => setPick(null)} className="rounded-2xl border-2 border-stone-200 py-4 text-lg font-bold">Cancel</button>
              <button onClick={() => add(pick, variant, mods)} className="rounded-2xl py-4 text-lg font-black text-white" style={{ background: accent }}>Add to order</button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

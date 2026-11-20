/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import { applyPayments, computeCart, gramsToUnit, isMeasured, parseCode, quantityForAmount, PAYMENT_METHODS, REFERENCE_REQUIRED, type CartLine, type PaymentInput, type PaymentMethod, type ScPwdClaim, type TaxConfig, parsePriceTiers, unitPriceFor } from "@precodes/core";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { api, useApi, qs } from "@/lib/api";
import { label, peso, toCentavos } from "@/lib/format";
import { useBranchRequired, useMe } from "@/components/me";
import { Button, Card, ErrorText, Field, Input, Modal, PageHeader, Select, useToast } from "@/components/ui";
import { OptionPicker, type Picked } from "@/components/options";
import { imageUrl } from "@/lib/image";
import { readScale, webSerialAvailable } from "@/lib/scale";
import { DISPLAY_CHANNEL, openCustomerDisplay, type DisplayState } from "@/lib/customer-display";

type Line = CartLine & { variantId?: string; modifiers?: { modifierId: string; name: string; priceDelta: number }[]; staffId?: string };
/** A cart entry. `sent` counts how many of this line have gone to the kitchen already. */
interface Item {
  line: Line;
  product: { id: string; name: string; selling_price: number; vat_exempt?: number; rx_required?: number; is_service?: number };
  sent?: number;
}

/**
 * Browser POS. Also the checkout step for tables, hotel folios and salon
 * appointments (opened with ?table=, ?held=, ?stay= or ?appointment=).
 * It needs internet: if the connection drops the cashier is told the sale
 * was not recorded. A retry reuses the same idempotency key and receipt number.
 */
function WebPos() {
  const { branchId, prompt } = useBranchRequired();
  const { can, modules, profile } = useMe();
  const isFreelance = profile.archetype === "freelance";
  const isFood = profile.archetype === "food";
  const hasKitchen = modules.includes("kitchen_tickets") || modules.includes("order_queue") || modules.includes("tables");
  // Palista: who the utang / receivable goes to.
  const [customerId, setCustomerId] = useState<string>("");
  const [custs, setCusts] = useState<any[] | null>(null);
  const [newSuki, setNewSuki] = useState("");
  const toast = useToast();
  const router = useRouter();
  const params = useSearchParams();
  const tableId = params.get("table");
  const stayId = params.get("stay");
  const appointmentId = params.get("appointment");
  // Job order pick-up (?job=): its lines, and the deposit already paid at drop-off.
  const jobId = params.get("job");
  // New member or renewal (?membership=): the plan's pass, activated after the sale.
  const membershipId = params.get("membership");
  // Selling a quotation (?quote=) at its prices and discount, or an event booking's balance (?booking=).
  const quoteId = params.get("quote");
  const bookingId = params.get("booking");
  // Digital menu order (?menuOrder=): charged here first; the kitchen gets it after payment.
  const menuOrderId = params.get("menuOrder");
  const [menuOrder, setMenuOrder] = useState<{ id: string; number: string; table: string | null } | null>(null);
  const [job, setJob] = useState<{ id: string; number: string; deposit: number; type?: "job_order" | "booking" } | null>(null);
  const [quoteDiscount, setQuoteDiscount] = useState(0);
  const [heldId, setHeldId] = useState<string | null>(params.get("held"));
  const biz = useApi("/businesses/me");
  const staffDir = useApi<any[]>(branchId ? `/staff/directory${qs({ branchId })}` : null);
  const table = useApi<any[]>(tableId && branchId && can("tables.serve") && modules.includes("tables") ? `/tables/board${qs({ branchId })}` : null);
  const [q, setQ] = useState("");
  const products = useApi<{ items: any[] }>(`/products${qs({ q, limit: 200 })}`);
  const [deviceId, setDeviceId] = useState<string | null>(null);
  const [storageChecked, setStorageChecked] = useState(false);
  const [switchTerminal, setSwitchTerminal] = useState(false);
  const [cart, setCart] = useState<Item[]>([]);
  const [split, setSplit] = useState<Set<string> | null>(null);
  const [sc, setSc] = useState<ScPwdClaim | null>(null);
  const [scForm, setScForm] = useState<{ type: "SC" | "PWD"; idNumber: string; name: string; party: number } | null>(null);
  // Same rule as the tablet app: food places pick dine-in, takeout, delivery or pickup; shops that deliver pick walk-in or delivery.
  const orderTypes: [string, string][] = isFood ? [["dine_in", "Dine-in"], ["takeout", "Takeout"], ["delivery", "Delivery"], ["pickup", "Pickup"]] : modules.includes("delivery") ? [["other", "Walk-in"], ["delivery", "Delivery"]] : [];
  /** Who and where a delivery goes; printed with the sale. */
  const [deliverTo, setDeliverTo] = useState("");
  const [channel, setChannel] = useState(tableId ? "dine_in" : isFood ? "takeout" : "other");
  const [payOpen, setPayOpen] = useState(false);
  const [payments, setPayments] = useState<PaymentInput[]>([]);
  const [pm, setPm] = useState<PaymentMethod>(isFreelance ? "bank_transfer" : "cash");
  const [amt, setAmt] = useState("");
  const [ref, setRef] = useState("");
  const [rx, setRx] = useState("");
  const [guests, setGuests] = useState("2");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<any | null>(null);
  const [picking, setPicking] = useState<any | null>(null);
  const attemptKey = useRef<string | null>(null);
  const attemptDoc = useRef<string | null>(null);
  const lineSeq = useRef(0);
  const loaded = useRef(false);

  const tableRow = table.data?.find((t) => t.id === tableId);
  const storageKey = branchId ? `pc_web_device_${branchId}` : null;
  const existingDevices = useApi<any[]>(branchId && can("pos.sell") ? "/devices" : null);
  const existingWebTerminals = useMemo(
    () => (existingDevices.data ?? []).filter((d) => d.branch_id === branchId && d.platform === "web" && d.status === "active"),
    [existingDevices.data, branchId],
  );
  const currentTerminal = existingWebTerminals.find((d) => d.id === deviceId) ?? null;

  useEffect(() => {
    if (!storageKey) {
      setDeviceId(null);
      setStorageChecked(false);
      return;
    }
    try {
      setDeviceId(localStorage.getItem(storageKey));
    } catch {
      setDeviceId(null);
    }
    setStorageChecked(true);
  }, [storageKey]);

  useEffect(() => {
    if (!storageChecked || !storageKey || !existingDevices.data) return;
    if (deviceId) {
      const valid = existingDevices.data.some((d) => d.id === deviceId && d.branch_id === branchId && d.status === "active");
      if (!valid) {
        try { localStorage.removeItem(storageKey); } catch { }
        setDeviceId(null);
      }
      return;
    }
    if (!switchTerminal && existingWebTerminals.length === 1) {
      try { localStorage.setItem(storageKey, existingWebTerminals[0].id); } catch { }
      setDeviceId(existingWebTerminals[0].id);
    }
  }, [storageChecked, storageKey, existingDevices.data, deviceId, branchId, switchTerminal, existingWebTerminals]);

  /** Load whatever this checkout is for: a table's open order, a hotel folio, or an appointment. */
  useEffect(() => {
    if (!branchId || loaded.current) return;
    loaded.current = true;
    const productInfo = async (id: string) => (await api(`/products/${id}`)) as Item["product"];
    (async () => {
      if (heldId) {
        const held = (await api<any[]>(`/pos/held-orders${qs({ branchId })}`)).find((h) => h.id === heldId);
        if (held) {
          const c = JSON.parse(held.cart);
          setCart(c.items ?? []);
          lineSeq.current = Math.max(0, ...(c.items ?? []).map((i: Item) => Number(i.line.lineId) || 0));
          if (held.guests) setGuests(String(held.guests));
        }
      } else if (stayId) {
        const folio = await api(`/stays/${stayId}/folio`);
        setChannel("other");
        setCart(await Promise.all(folio.lines.map(async (l: Line) => ({ line: { ...l, lineId: String(++lineSeq.current) }, product: { ...(await productInfo(l.productId)), name: l.name } }))));
      } else if (jobId) {
        const j = await api(`/job-orders/${jobId}`);
        if (j.customer_id) setCustomerId(j.customer_id);
        setJob({ id: j.id, number: j.number, deposit: Math.max(0, j.deposit_paid - j.deposit_applied) });
        setCart(await Promise.all(j.items.map(async (l: any) => { const p = await productInfo(l.productId); return { product: { ...p, name: l.name }, line: { lineId: String(++lineSeq.current), productId: l.productId, name: l.name, unitPrice: l.unitPrice, quantity: l.quantity, vatExempt: !!p.vat_exempt } }; })));
      } else if (menuOrderId) {
        const o = await api(`/menu-orders/${menuOrderId}`);
        if (o.state !== "pending") { toast(`${o.number} is ${o.state}. Nothing to charge.`, true); return; }
        setMenuOrder({ id: o.id, number: o.number, table: o.table_label });
        setChannel(o.order_type ?? "dine_in");
        setCart(await Promise.all(o.items.map(async (l: any) => { const p = await productInfo(l.productId); return { product: { ...p, name: l.name }, line: { lineId: String(++lineSeq.current), productId: l.productId, name: l.name, unitPrice: l.unitPrice, quantity: l.quantity, vatExempt: !!p.vat_exempt, variantId: l.variantId, modifiers: l.modifiers?.length ? l.modifiers : undefined, modifierTotal: (l.modifiers ?? []).reduce((s: number, m: any) => s + m.priceDelta, 0) || undefined } }; })));
      } else if (quoteId) {
        const q = await api(`/quotations/${quoteId}`);
        if (q.customer_id) setCustomerId(q.customer_id);
        if (q.discount > 0) setQuoteDiscount(q.discount);
        setCart(await Promise.all(q.items.map(async (l: any) => { const p = await productInfo(l.productId); return { product: { ...p, name: l.name }, line: { lineId: String(++lineSeq.current), productId: l.productId, name: l.name, unitPrice: l.unitPrice, quantity: l.quantity, vatExempt: !!p.vat_exempt } }; })));
      } else if (bookingId) {
        const bk = await api(`/event-bookings/${bookingId}`);
        if (bk.customer_id) setCustomerId(bk.customer_id);
        setJob({ id: bk.id, number: bk.number, deposit: Math.max(0, bk.deposit_paid - bk.deposit_applied), type: "booking" });
        setCart(await Promise.all(bk.items.map(async (l: any) => { const p = await productInfo(l.productId); return { product: { ...p, name: l.name }, line: { lineId: String(++lineSeq.current), productId: l.productId, name: l.name, unitPrice: l.unitPrice, quantity: l.quantity, vatExempt: !!p.vat_exempt } }; })));
      } else if (membershipId) {
        const m = await api(`/memberships/${membershipId}`);
        const p = await productInfo(m.product_id);
        if (m.customer_id) setCustomerId(m.customer_id);
        setCart([{ product: { ...p, name: `${m.plan_name} · ${m.member_name}` }, line: { lineId: String(++lineSeq.current), productId: p.id, name: p.name, unitPrice: p.selling_price, quantity: 1, vatExempt: !!p.vat_exempt } }]);
      } else if (appointmentId) {
        const ap = await api(`/appointments/${appointmentId}`);
        const p = await productInfo(ap.service_id);
        setCart([{ product: p, line: { lineId: String(++lineSeq.current), productId: p.id, name: p.name, unitPrice: p.selling_price, quantity: 1, vatExempt: !!p.vat_exempt, staffId: ap.staff_id ?? undefined } }]);
      }
    })().catch((e) => toast((e as Error).message, true));
  }, [branchId, heldId, stayId, appointmentId, jobId, membershipId, quoteId, bookingId, menuOrderId, toast]);

  const registerBrowser = async () => {
    try {
      const fpKey = `pc_web_fp_${branchId}`;
      let fp = localStorage.getItem(fpKey);
      if (!fp) {
        fp = `web-${crypto.randomUUID()}`;
        localStorage.setItem(fpKey, fp);
      }
      const r = await api("/devices", { body: { branchId, name: "Web POS", platform: "web", hardwareFingerprint: fp } });
      localStorage.setItem(storageKey!, r.deviceId);
      setSwitchTerminal(false);
      setDeviceId(r.deviceId);
      existingDevices.reload();
      toast(`This browser is terminal ${r.terminalCode ?? "T01"}`);
    } catch (e) {
      toast((e as Error).message, true);
    }
  };

  const linkExistingBrowserTerminal = (dev: { id: string; terminal_code: string }) => {
    localStorage.setItem(storageKey!, dev.id);
    setSwitchTerminal(false);
    setDeviceId(dev.id);
    toast(`Connected to terminal ${dev.terminal_code}`);
  };

  const tax: TaxConfig | null = biz.data ? { vatRegistered: !!biz.data.vat_registered, vatRateBps: biz.data.vat_rate_bps, scPwdDiscountBps: biz.data.sc_pwd_discount_bps, scPwdVatExempt: !!biz.data.sc_pwd_vat_exempt } : null;
  /** Lines being paid now: everything, or the ones ticked for a split bill. */
  // Wholesale prices apply by quantity, the same rule as the tablets.
  const priced = (c: (typeof cart)[number]) => {
    const tiers = parsePriceTiers((c.product as { price_tiers?: unknown }).price_tiers);
    if (!tiers.length) return c;
    return { ...c, line: { ...c.line, unitPrice: c.line.unitPrice - c.product.selling_price + unitPriceFor(c.product.selling_price, tiers, c.line.quantity) } };
  };
  const paying = (split ? cart.filter((c) => split.has(c.line.lineId)) : cart).map(priced);
  const totals = useMemo(() => {
    if (!tax || paying.length === 0) return null;
    try {
      return computeCart({ lines: paying.map((c) => c.line), scPwd: sc ? [sc] : [], orderDiscount: quoteDiscount ? { kind: "fixed", amount: quoteDiscount, reason: "Quotation" } : undefined }, tax);
    } catch {
      return null;
    }
  }, [paying, sc, tax, quoteDiscount]);
  const changed = () => {
    attemptKey.current = null;
    setDone(null);
  };

  // Customer screen: send the order to the display window whenever it changes.
  const display = useRef<BroadcastChannel | null>(null);
  const lastDisplay = useRef<DisplayState | null>(null);
  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;
    const ch = new BroadcastChannel(DISPLAY_CHANNEL);
    ch.onmessage = () => {
      if (lastDisplay.current) ch.postMessage(lastDisplay.current);
    };
    display.current = ch;
    return () => ch.close();
  }, []);
  useEffect(() => {
    const state: DisplayState = {
      business: biz.data?.name ?? "",
      lines: paying.map((c) => ({ name: c.line.name, qty: c.line.quantity, amount: Math.round((c.line.unitPrice + (c.line.modifierTotal ?? 0)) * c.line.quantity) })),
      total: totals?.total ?? 0,
      paid: done && cart.length === 0 ? { total: done.total ?? 0, change: done.change ?? 0 } : null,
    };
    lastDisplay.current = state;
    display.current?.postMessage(state);
  }, [paying, totals, done, cart.length, biz.data?.name]);

  // Sold by kilo, liter or meter: ask for the weight or the peso amount first.
  const [weigh, setWeigh] = useState<{ p: any; lineId?: string; by: "qty" | "amount"; value: string } | null>(null);
  const weighQty = weigh ? (weigh.by === "qty" ? Number(weigh.value) || 0 : quantityForAmount(toCentavos(weigh.value) ?? 0, weigh.p.selling_price)) : 0;
  // Live weight from a USB/serial scale (Chrome/Edge on a computer).
  const [scaleLive, setScaleLive] = useState<{ stable: boolean } | null>(null);
  const scaleStop = useRef<AbortController | null>(null);
  const toggleScale = async () => {
    if (scaleStop.current) { scaleStop.current.abort(); scaleStop.current = null; setScaleLive(null); return; }
    const ctl = new AbortController();
    scaleStop.current = ctl;
    setScaleLive({ stable: false });
    try {
      await readScale((rd) => {
        const q = gramsToUnit(rd.grams, weigh?.p.unit ?? "kg");
        if (q !== null && q >= 0) { setWeigh((w) => (w ? { ...w, by: "qty", value: String(q) } : w)); setScaleLive({ stable: rd.stable }); }
      }, ctl.signal);
    } catch (e) {
      toast(`Scale: ${(e as Error).message}`, true);
    } finally {
      scaleStop.current = null;
      setScaleLive(null);
    }
  };
  const confirmWeigh = () => {
    scaleStop.current?.abort();
    if (!weigh || weighQty <= 0) return;
    if (weigh.lineId) setQty(weigh.lineId, weighQty);
    else setCart((c) => [...c, { product: weigh.p, line: { lineId: String(++lineSeq.current), productId: weigh.p.id, name: weigh.p.name, unitPrice: weigh.p.selling_price, quantity: weighQty, vatExempt: !!weigh.p.vat_exempt } }]);
    setWeigh(null);
    changed();
  };
  const add = async (p: any) => {
    if (p.option_count > 0) return setPicking(await api(`/products/${p.id}`));
    if (isMeasured(p.unit)) return setWeigh({ p, by: "qty", value: "" });
    setCart((c) => {
      const i = c.findIndex((x) => x.product.id === p.id && !x.line.modifiers && !x.line.variantId && !x.product.is_service);
      if (i >= 0) return c.map((x, j) => (j === i ? { ...x, line: { ...x.line, quantity: x.line.quantity + 1 } } : x));
      return [...c, { product: p, line: { lineId: String(++lineSeq.current), productId: p.id, name: p.name, unitPrice: p.selling_price, quantity: 1, vatExempt: !!p.vat_exempt } }];
    });
    changed();
  };
  const addPicked = (p: any, pick: Picked) => {
    setPicking(null);
    setCart((c) => [...c, { product: { ...p, name: pick.label ? `${p.name} (${pick.label})` : p.name }, line: { lineId: String(++lineSeq.current), productId: p.id, name: p.name, unitPrice: pick.unitPrice, quantity: 1, vatExempt: !!p.vat_exempt, modifierTotal: pick.modifiers.reduce((a, m) => a + m.price_delta, 0), variantId: pick.variant?.id, modifiers: pick.modifiers.map((m) => ({ modifierId: m.id, name: m.name, priceDelta: m.price_delta })) } }]);
    changed();
  };
  const setQty = (lineId: string, qn: number) => {
    setCart((c) => (qn <= 0 ? c.filter((x) => x.line.lineId !== lineId || (x.sent ?? 0) > 0) : c.map((x) => (x.line.lineId === lineId ? { ...x, line: { ...x.line, quantity: Math.max(qn, x.sent ?? 0) } } : x))));
    changed();
  };
  const setStaff = (lineId: string, staffId: string) => setCart((c) => c.map((x) => (x.line.lineId === lineId ? { ...x, line: { ...x.line, staffId: staffId || undefined } } : x)));

  /** Table orders are kept on the server as held orders so any terminal can continue them. */
  const saveToTable = async (items: Item[] = cart): Promise<string> => {
    const id = heldId ?? crypto.randomUUID();
    await api("/pos/held-orders", { body: { id, branchId, deviceId, tableId, label: tableRow?.label, guests: Number(guests) || undefined, cart: { items } } });
    setHeldId(id);
    return id;
  };

  const sendToKitchen = async () => {
    const pending = cart.filter((c) => c.line.quantity > (c.sent ?? 0));
    if (!pending.length) return toast("Everything is already in the kitchen");
    try {
      const canHoldTable = Boolean(tableId && can("pos.hold"));
      const sourceId = canHoldTable ? await saveToTable() : crypto.randomUUID();
      const r = await api("/kitchen/tickets", {
        body: {
          branchId,
          sourceType: canHoldTable ? "held_order" : "sale",
          sourceId,
          tableLabel: tableRow?.label,
          channel,
          items: pending.map((c) => ({ name: c.product.name, quantity: c.line.quantity - (c.sent ?? 0), modifiers: c.line.modifiers ?? [] })),
        },
      });
      const next = cart.map((c) => ({ ...c, sent: c.line.quantity }));
      setCart(next);
      if (canHoldTable) await saveToTable(next);
      toast(`Sent to kitchen as #${r.ticketNumber}`);
    } catch (e) {
      toast((e as Error).message, true);
    }
  };

  const tendered = payments.reduce((a, p) => a + p.amount, 0);
  const remaining = totals ? Math.max(0, totals.total - tendered) : 0;
  const needsRx = paying.some((c) => c.product.rx_required);

  const addPayment = () => {
    setError(null);
    const v = toCentavos(amt);
    if (!v) return setError("Enter an amount");
    if (REFERENCE_REQUIRED.has(pm) && !ref.trim()) return setError(`${label(pm)} needs the reference number`);
    if (pm !== "cash" && v > remaining) return setError("Non-cash payment cannot be more than the balance");
    if (pm === "credit" && !customerId) return setError(`Pick the ${profile.terms.customerSingular.toLowerCase()} for this ${profile.terms.creditKindLabel.toLowerCase()}`);
    setPayments([...payments, { method: pm, amount: v, reference: ref.trim() || undefined }]);
    setRef("");
    setAmt("");
  };

  const charge = async () => {
    if (!totals || !deviceId) return;
    if (needsRx && !rx.trim()) return setError("Enter the prescription reference");
    setBusy(true);
    setError(null);
    try {
      applyPayments(totals.total, payments);
      attemptKey.current ??= crypto.randomUUID();
      attemptDoc.current ??= (await api("/pos/doc-number", { body: { deviceId, docType: "SI" } })).docNumber as string;
      const r = await api("/sales", {
        body: {
          idempotencyKey: attemptKey.current,
          branchId,
          deviceId,
          docNumber: attemptDoc.current,
          channel,
          localCreatedAt: new Date().toISOString(),
          lines: paying.map((c) => c.line),
          scPwd: sc ? [sc] : undefined,
          clientTotal: totals.total,
          payments,
          customerId: customerId || undefined,
          rxReference: rx.trim() || undefined,
          depositFrom: job ? { type: job.type ?? "job_order", id: job.id } : undefined,
          orderDiscount: quoteDiscount ? { kind: "fixed", amount: quoteDiscount, reason: "Quotation" } : undefined,
          fromQuote: quoteId ?? undefined,
          notes: channel === "delivery" && deliverTo.trim() ? `Deliver to: ${deliverTo.trim()}` : undefined,
        },
      });
      const left = split ? cart.filter((c) => !split.has(c.line.lineId)) : [];
      // Close whatever this checkout was for.
      if (stayId) await api(`/stays/${stayId}/checkout`, { body: { saleId: r.saleId } });
      if (appointmentId) await api(`/appointments/${appointmentId}`, { method: "PATCH", body: { status: "done", saleId: r.saleId } });
      if (job && job.type === "booking") { await api(`/records/booking/${job.id}/close`, { body: { saleId: r.saleId } }); setJob(null); }
      else if (job) { await api(`/job-orders/${job.id}/claim`, { body: { saleId: r.saleId } }); setJob(null); }
      if (quoteId) { await api(`/records/quotation/${quoteId}/close`, { body: { saleId: r.saleId } }); setQuoteDiscount(0); }
      if (menuOrder) {
        await api(`/records/menu_order/${menuOrder.id}/close`, { body: { saleId: r.saleId } });
        // Paid: now the kitchen makes it.
        if (modules.includes("kitchen_tickets") || modules.includes("order_queue")) {
          await api("/kitchen/tickets", { body: { branchId, sourceType: "sale", sourceId: r.saleId, tableLabel: menuOrder.table ?? undefined, channel, items: paying.map((c) => ({ name: c.product.name, quantity: c.line.quantity, modifiers: c.line.modifiers ?? [] })) } }).catch(() => toast("Paid, but the kitchen did not get it. Send it from the Kitchen screen.", true));
        }
        setMenuOrder(null);
      }
      if (membershipId) { const m = await api(`/memberships/${membershipId}/activate`, { body: { saleId: r.saleId } }); toast(`${m.member_name}: ${m.state_label}`); }
      if (heldId && left.length === 0) await api(`/pos/held-orders/${heldId}/resume`, { method: "POST", body: {} });
      if (heldId && left.length > 0) await saveToTable(left);
      setDone(r);
      setCart(left);
      setSplit(null);
      setSc(null);
      setPayments([]);
      setDeliverTo("");
      setRx("");
      setPayOpen(false);
      attemptKey.current = null;
      attemptDoc.current = null;
    } catch (e) {
      setError(`${(e as Error).message}. The sale was not recorded unless it appears in Sales.`);
    } finally {
      setBusy(false);
    }
  };

  if (!branchId) return <div><PageHeader title={profile.nav.pos} />{prompt}</div>;
  if (!storageChecked || (!deviceId && existingDevices.loading))
    return <PageHeader title={profile.nav.pos} description="Connecting terminal…" />;
  if (!deviceId)
    return (
      <div className="max-w-lg space-y-4">
        <PageHeader title={profile.nav.pos} description={isFreelance ? "Enable browser invoicing once so every client invoice gets a sequential BIR-ready document number." : "Each browser used as a POS is registered as a terminal so its receipts have their own numbers."} />
        {(existingWebTerminals.length > 0 || can("devices.manage")) ? (
          <div className="flex flex-wrap gap-2.5">
            {existingWebTerminals.map((d) => (
              <Button key={d.id} variant={can("devices.manage") && existingWebTerminals.length === 0 ? "secondary" : "primary"} onClick={() => linkExistingBrowserTerminal(d)}>
                Use {d.terminal_code} ({d.name})
              </Button>
            ))}
            {can("devices.manage") && (
              <Button variant={existingWebTerminals.length > 0 ? "secondary" : "primary"} onClick={registerBrowser}>
                {isFreelance ? "Enable browser invoicing" : existingWebTerminals.length > 0 ? "Register new terminal" : "Register this browser as a terminal"}
              </Button>
            )}
          </div>
        ) : (
          <p className="text-sm">Ask the owner to sign in once and register a Web POS terminal for this branch.</p>
        )}
      </div>
    );

  const title = menuOrder ? `Menu order ${menuOrder.number}${menuOrder.table ? ` · ${menuOrder.table}` : ""}` : quoteId ? (isFreelance ? "Proposal invoice" : "Quotation sale") : bookingId ? "Event balance" : membershipId ? (isFreelance ? "Retainer invoice" : "Membership payment") : job ? (isFreelance ? `Project ${job.number}` : `Pick-up ${job.number}`) : tableRow ? `Table ${tableRow.label}` : stayId ? "Hotel check-out" : appointmentId ? "Appointment check-out" : null;

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_420px]">
      <div>
        <Input placeholder={isFreelance ? "Search service or package" : "Search or scan barcode"} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && parseCode(q)) { e.preventDefault(); router.push(`/scan?code=${encodeURIComponent(q)}`); return; } if (e.key === "Enter" && products.data?.items.length === 1) { void add(products.data.items[0]); setQ(""); } }} autoFocus />
        <div className="mt-4 grid grid-cols-2 gap-3 pb-20 sm:grid-cols-3 lg:pb-0 xl:grid-cols-4">
          {products.data?.items.filter((p) => !p.is_ingredient && !String(p.sku ?? "").startsWith("ROOM-")).map((p) => (
            <button key={p.id} onClick={() => add(p)} className="rounded-2xl border border-stone-200/80 bg-white p-3 text-left shadow-[0_1px_2px_rgba(2,32,95,0.04)] transition active:scale-[0.98] hover:border-emerald-700">
              {p.image_id && <img src={imageUrl(p.id, p.image_id)} alt="" loading="lazy" className="mb-2 aspect-square w-full rounded object-cover" />}
              <div className="font-medium">{p.name}</div>
              <div className="text-sm font-semibold text-navy">{peso(p.selling_price)}</div>
            </button>
          ))}
        </div>
      </div>
      {cart.length > 0 && (
        <a href="#cart" className="fixed inset-x-4 bottom-[calc(76px+env(safe-area-inset-bottom))] z-20 flex items-center justify-between rounded-2xl bg-navy px-5 py-3.5 text-white shadow-xl lg:hidden">
          <span className="font-semibold">View cart <span className="font-normal text-white/70">{cart.reduce((n, c) => n + c.line.quantity, 0)} item(s)</span></span>
          <span className="font-bold tabular-nums">{totals ? peso(totals.total) : ""}</span>
        </a>
      )}
      <div id="cart" className="scroll-mt-20">
        <Card
          title={title ?? (isFreelance ? "Client invoice" : "Cart")}
          actions={
            <div className="flex items-center gap-2">
              {!isFreelance && (
                <button
                  type="button"
                  onClick={openCustomerDisplay}
                  title="Open a screen for the customer (second monitor)"
                  className="rounded-lg border border-stone-200 px-2 py-1 text-xs font-medium text-stone-600 hover:border-navy hover:text-navy"
                >
                  Customer screen
                </button>
              )}
              {currentTerminal && (can("devices.manage") || existingWebTerminals.length > 1) && (
                <button
                  type="button"
                  onClick={() => {
                    try { localStorage.removeItem(storageKey!); } catch { }
                    setSwitchTerminal(true);
                    setDeviceId(null);
                  }}
                  title="Switch or register terminal"
                  className="rounded-lg border border-stone-200 px-2 py-1 text-xs font-medium text-stone-600 hover:border-navy hover:text-navy"
                >
                  {currentTerminal.terminal_code}
                </button>
              )}
              {!stayId && orderTypes.length > 0 && <Select value={channel} onChange={(e) => setChannel(e.target.value)} className="w-32" aria-label="Order type">{orderTypes.map(([c, l]) => <option key={c} value={c}>{l}</option>)}</Select>}
              {channel === "delivery" && <Input value={deliverTo} onChange={(e) => setDeliverTo(e.target.value)} maxLength={300} placeholder="Name, mobile number, address and landmark" aria-label="Delivery details" className="min-w-56 flex-1" />}
            </div>
          }
        >
          {tableRow && <div className="mb-3 flex items-center gap-2 text-sm"><span>Guests</span><Input className="w-16" type="number" min={1} value={guests} onChange={(e) => setGuests(e.target.value)} /></div>}
          {cart.length === 0 && <p className="text-sm text-stone-500">Click a {profile.terms.itemSingular.toLowerCase()} to add it.</p>}
          {cart.map((c) => (
            <div key={c.line.lineId} className="border-b border-stone-100 py-2 text-sm">
              <div className="flex items-center justify-between gap-2">
                {split && <input type="checkbox" checked={split.has(c.line.lineId)} onChange={(e) => { const n = new Set(split); e.target.checked ? n.add(c.line.lineId) : n.delete(c.line.lineId); setSplit(n); changed(); }} aria-label={`Pay ${c.product.name} now`} />}
                <div className="flex-1">{c.product.name}{(c.sent ?? 0) > 0 && <span className="ml-1 text-xs text-emerald-700">· {c.sent} in kitchen</span>}<div className="text-xs text-stone-500">{peso(c.line.unitPrice + (c.line.modifierTotal ?? 0))}</div></div>
                {!stayId && (
                  isMeasured((c.product as any).unit) ? (
                    <button onClick={() => setWeigh({ p: c.product, lineId: c.line.lineId, by: "qty", value: String(c.line.quantity) })} className="rounded-full border border-stone-300 px-3 py-1.5 text-sm tabular-nums">{c.line.quantity} {(c.product as any).unit}</button>
                  ) : (
                    <div className="flex items-center gap-2">
                      <button onClick={() => setQty(c.line.lineId, c.line.quantity - 1)} aria-label="Less" className="grid h-9 w-9 place-items-center rounded-full border border-stone-300 text-lg">−</button>
                      <span className="w-6 text-center">{c.line.quantity}</span>
                      <button onClick={() => setQty(c.line.lineId, c.line.quantity + 1)} aria-label="More" className="grid h-9 w-9 place-items-center rounded-full border border-stone-300 text-lg">+</button>
                    </div>
                  )
                )}
                <span className="w-20 text-right tabular-nums">{peso((c.line.unitPrice + (c.line.modifierTotal ?? 0)) * c.line.quantity)}</span>
              </div>
              {!!c.product.is_service && !isFreelance && (
                <Select className="mt-1" value={c.line.staffId ?? ""} onChange={(e) => setStaff(c.line.lineId, e.target.value)} aria-label="Done by">
                  <option value="">Done by…</option>
                  {staffDir.data?.map((s) => <option key={s.id} value={s.id}>{s.full_name}</option>)}
                </Select>
              )}
            </div>
          ))}
          {totals && (
            <div className="mt-3 space-y-1 text-sm">
              {split && <div className="text-xs text-stone-500">Paying {paying.length} of {cart.length} line(s)</div>}
              <div className="flex justify-between"><span>Subtotal</span><span>{peso(totals.grossSales)}</span></div>
              {totals.scPwdDiscount > 0 && <div className="flex justify-between"><span>SC/PWD (VAT removed + 20%)</span><span>-{peso(totals.scPwdDiscount + totals.scPwdVatRemoved)}</span></div>}
              {tax?.vatRegistered && <div className="flex justify-between text-stone-500"><span>VAT included</span><span>{peso(totals.vatAmount)}</span></div>}
              <div className="flex justify-between text-lg font-semibold"><span>Total</span><span>{peso(totals.total)}</span></div>
            </div>
          )}
          <div className="mt-4 flex flex-wrap gap-2">
            {can("kitchen.view") && hasKitchen && !stayId && <Button variant="secondary" disabled={!cart.length} onClick={sendToKitchen}>Send to kitchen</Button>}
            {tableId && can("pos.hold") && <Button variant="secondary" disabled={!cart.length} onClick={async () => { await saveToTable(); toast("Saved to table"); router.push("/tables"); }}>Save to table</Button>}
            {cart.length > 1 && modules.includes("split_bill") && <Button variant="secondary" onClick={() => { setSplit(split ? null : new Set()); changed(); }}>{split ? "Cancel split" : "Split bill"}</Button>}
            {!isFreelance && <Button variant="secondary" disabled={!cart.length} onClick={() => (sc ? setSc(null) : setScForm({ type: "SC", idNumber: "", name: "", party: Number(guests) || 1 }))}>{sc ? "Remove SC/PWD" : "SC / PWD"}</Button>}
            <Button className="flex-1" disabled={!totals} onClick={() => {
              setPayOpen(true);
              setError(null);
              if (Number(biz.data?.loyalty_pesos_per_point) > 0 && can("customers.manage") && !custs) {
                api<any[]>("/customers").then(setCusts).catch(() => setCusts([]));
              }
              const dep = job && totals ? Math.min(job.deposit, totals.total) : 0;
              if (dep > 0) setPayments([{ method: "deposit", amount: dep }]);
              setAmt(totals ? ((totals.total - dep) / 100).toFixed(2) : "");
            }}>{isFreelance ? "Issue invoice" : "Charge"} {totals ? peso(totals.total) : ""}</Button>
          </div>
          {done && <p className="mt-4 rounded-xl bg-emerald-50 p-3 text-sm">Saved {done.docNumber}. {done.change > 0 && <b>Change {peso(done.change)}</b>} <a className="underline" href={`/sales/${done.saleId}`}>View</a>{(stayId || appointmentId) && " · Checked out."}</p>}
        </Card>
      </div>

      {picking && <OptionPicker product={picking} variants={picking.variants} modifiers={picking.modifiers} onClose={() => setPicking(null)} onPick={(pick) => addPicked(picking, pick)} />}

      <Modal open={!!weigh} title={weigh ? `${weigh.p.name} · ${peso(weigh.p.selling_price)}/${weigh.p.unit}` : ""} onClose={() => { scaleStop.current?.abort(); setWeigh(null); }} footer={<Button disabled={weighQty <= 0 || (scaleLive !== null && !scaleLive.stable)} onClick={confirmWeigh}>{weigh?.lineId ? "Update" : "Add to order"}</Button>}>
        {weigh && (
          <div className="space-y-3">
            <div className="flex gap-2">
              <Button variant={weigh.by === "qty" ? "primary" : "secondary"} onClick={() => setWeigh({ ...weigh, by: "qty", value: "" })}>By {weigh.p.unit}</Button>
              <Button variant={weigh.by === "amount" ? "primary" : "secondary"} onClick={() => setWeigh({ ...weigh, by: "amount", value: "" })}>By peso amount</Button>
            </div>
            <Field label={weigh.by === "qty" ? "Weight from the scale" : "How much will they buy? (₱)"}>
              <Input autoFocus inputMode="decimal" value={weigh.value} onChange={(e) => setWeigh({ ...weigh, value: e.target.value })} />
            </Field>
            <div className="flex flex-wrap gap-2">
              {(weigh.by === "qty" ? (weigh.p.unit === "kg" ? ["0.25", "0.5", "1", "2"] : ["1", "2", "3", "5"]) : ["20", "50", "100", "200"]).map((v) => (
                <button key={v} onClick={() => setWeigh({ ...weigh, value: v })} className="rounded-full border border-stone-300 px-3 py-1 text-sm">{weigh.by === "amount" ? `₱${v}` : `${v} ${weigh.p.unit}`}</button>
              ))}
            </div>
            {weigh.by === "qty" && gramsToUnit(1000, weigh.p.unit) !== null && webSerialAvailable() && (
              <Button variant="secondary" onClick={toggleScale}>{scaleLive ? `Scale: ${scaleLive.stable ? "steady" : "moving…"} · tap to stop` : "Read from scale"}</Button>
            )}
            {weighQty > 0 && <p className="text-center tabular-nums">{weighQty} {weigh.p.unit} = {peso(Math.round(weighQty * weigh.p.selling_price))}</p>}
          </div>
        )}
      </Modal>
      <Modal open={!!scForm} title="Senior Citizen / PWD" onClose={() => setScForm(null)} footer={<Button disabled={!scForm?.idNumber} onClick={() => { setSc({ type: scForm!.type, idNumber: scForm!.idNumber, name: scForm!.name, share: 1 / scForm!.party }); setScForm(null); changed(); }}>Apply</Button>}>
        {scForm && (
          <>
            <Field label="Type"><Select value={scForm.type} onChange={(e) => setScForm({ ...scForm, type: e.target.value as "SC" | "PWD" })}><option value="SC">Senior Citizen</option><option value="PWD">PWD</option></Select></Field>
            <Field label="Name on ID"><Input value={scForm.name} onChange={(e) => setScForm({ ...scForm, name: e.target.value })} /></Field>
            <Field label="ID number"><Input value={scForm.idNumber} onChange={(e) => setScForm({ ...scForm, idNumber: e.target.value })} /></Field>
            <Field label="People sharing the order" hint="The discount covers their share only"><Input type="number" min={1} value={scForm.party} onChange={(e) => setScForm({ ...scForm, party: Math.max(1, Number(e.target.value)) })} /></Field>
          </>
        )}
      </Modal>

      <Modal open={payOpen} title={`${isFreelance ? "Issue invoice" : "Charge"} ${totals ? peso(totals.total) : ""}`} onClose={() => setPayOpen(false)} footer={<Button disabled={remaining > 0 || busy} onClick={charge}>{busy ? "Saving…" : isFreelance ? "Save & issue invoice" : "Complete sale"}</Button>}>
        {needsRx && <Field label="Prescription reference" hint="Doctor, PRC number and Rx date. Required for prescription medicine."><Input value={rx} onChange={(e) => setRx(e.target.value)} /></Field>}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          <Select value={pm} onChange={(e) => { const m = e.target.value as PaymentMethod; setPm(m); if (m === "credit" && !custs) api<any[]>("/customers").then(setCusts).catch(() => setCusts([])); }}>{PAYMENT_METHODS.filter((m) => m !== "deposit" && (m !== "credit" || (modules.includes("credit") && can("customers.manage")))).map((m) => <option key={m} value={m}>{m === "credit" ? (isFreelance ? "Send unpaid invoice (net terms)" : profile.nav.credit) : label(m)}</option>)}</Select>
          <Input inputMode="decimal" placeholder="Amount ₱" value={amt} onChange={(e) => setAmt(e.target.value)} />
          <Button variant="secondary" onClick={addPayment} disabled={remaining === 0}>Add</Button>
        </div>
        {(pm === "credit" || (Number(biz.data?.loyalty_pesos_per_point) > 0 && can("customers.manage"))) && (
          <div className="space-y-2 rounded-xl bg-page p-3">
            <Select value={customerId} onChange={(e) => setCustomerId(e.target.value)} aria-label={profile.terms.customerSingular}>
              <option value="">{pm === "credit" ? `Pick ${profile.terms.customerSingular.toLowerCase()}` : `Optional: pick ${profile.terms.customerSingular.toLowerCase()} for suki points`}</option>
              {(custs ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}{c.credit_balance ? ` (owes ${peso(c.credit_balance)})` : ""}{c.loyalty_points ? ` · ${c.loyalty_points} pts` : ""}</option>)}
            </Select>
            <div className="flex gap-2"><Input placeholder={`Or add new ${profile.terms.customerSingular.toLowerCase()}`} value={newSuki} onChange={(e) => setNewSuki(e.target.value)} /><Button variant="secondary" disabled={newSuki.trim().length < 2} onClick={async () => { const c = await api<{ id: string }>("/customers", { body: { name: newSuki.trim() } }); setCusts([...(custs ?? []), { id: c.id, name: newSuki.trim(), credit_balance: 0, loyalty_points: 0 }]); setCustomerId(c.id); setNewSuki(""); }}>Add</Button></div>
            {pm === "credit" && (() => { const c = custs?.find((x) => x.id === customerId); return c?.credit_limit != null && c.credit_balance + (toCentavos(amt) ?? 0) > c.credit_limit ? <p className="text-xs font-semibold text-red-700">Over this {profile.terms.customerSingular.toLowerCase()}&apos;s limit of {peso(c.credit_limit)}.</p> : null; })()}
          </div>
        )}
        {REFERENCE_REQUIRED.has(pm) && <Input placeholder={`${label(pm)} reference number`} value={ref} onChange={(e) => setRef(e.target.value)} />}
        <ul className="text-sm">{payments.map((p, i) => <li key={i} className="flex justify-between"><span>{label(p.method)} {p.reference && `· ${p.reference}`}</span><span>{peso(p.amount)} <button onClick={() => setPayments(payments.filter((_, j) => j !== i))} aria-label="Remove">✕</button></span></li>)}</ul>
        <div className="flex justify-between text-sm"><span>Balance</span><b>{peso(remaining)}</b></div>
        {totals && tendered > totals.total && <div className="flex justify-between text-lg"><span>Change</span><b>{peso(tendered - totals.total)}</b></div>}
        <ErrorText>{error}</ErrorText>
      </Modal>
    </div>
  );
}

export default function WebPosPage() {
  return (
    <Suspense>
      <WebPos />
    </Suspense>
  );
}

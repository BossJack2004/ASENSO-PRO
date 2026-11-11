"use client";

import { applyPayments, computeCart, PAYMENT_METHODS, REFERENCE_REQUIRED, type CartLine, type PaymentInput, type PaymentMethod, type ScPwdClaim, type TaxConfig } from "@precodes/core";
import { useEffect, useMemo, useRef, useState } from "react";
import { api, useApi, qs } from "@/lib/api";
import { label, peso, toCentavos } from "@/lib/format";
import { useBranchRequired, useMe } from "@/components/me";
import { Button, Card, ErrorText, Field, Input, Modal, PageHeader, Select, useToast } from "@/components/ui";
import { OptionPicker, type Picked } from "@/components/options";
import { imageUrl } from "@/lib/image";

/**
 * Browser POS for counters with a PC and internet. It uses the same cart
 * engine as the tablet and the server. Unlike the tablet app it does not
 * work offline: if the connection drops, the sale is not recorded and the
 * cashier is told so. Use the tablet or desktop app where internet is unreliable.
 */
export default function WebPos() {
  const { branchId, prompt } = useBranchRequired();
  const { can } = useMe();
  const toast = useToast();
  const biz = useApi("/businesses/me");
  const [q, setQ] = useState("");
  const products = useApi<{ items: any[] }>(`/products${qs({ q, limit: 200 })}`);
  const [deviceId, setDeviceId] = useState<string | null>(null);
  const [cart, setCart] = useState<{ line: CartLine; product: any }[]>([]);
  const [sc, setSc] = useState<ScPwdClaim | null>(null);
  const [scForm, setScForm] = useState<{ type: "SC" | "PWD"; idNumber: string; name: string; party: number } | null>(null);
  const [channel, setChannel] = useState("takeout");
  const [payOpen, setPayOpen] = useState(false);
  const [payments, setPayments] = useState<PaymentInput[]>([]);
  const [pm, setPm] = useState<PaymentMethod>("cash");
  const [amt, setAmt] = useState("");
  const [ref, setRef] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<any | null>(null);
  const attemptKey = useRef<string | null>(null);
  // The receipt number reserved for the current attempt, reused on retry so numbers have no gaps.
  const attemptDoc = useRef<string | null>(null);
  const lineSeq = useRef(0);

  const storageKey = branchId ? `pc_web_device_${branchId}` : null;
  useEffect(() => {
    if (!storageKey) return;
    try {
      setDeviceId(localStorage.getItem(storageKey));
    } catch {
      setDeviceId(null);
    }
  }, [storageKey]);

  const registerBrowser = async () => {
    try {
      const fp = `web-${crypto.randomUUID()}`;
      const r = await api("/devices", { body: { branchId, name: `Web POS ${navigator.platform || ""}`.trim(), platform: "web", hardwareFingerprint: fp } });
      localStorage.setItem(storageKey!, r.deviceId);
      setDeviceId(r.deviceId);
      toast(`This browser is terminal ${r.terminalCode}`);
    } catch (e) {
      toast((e as Error).message, true);
    }
  };

  const tax: TaxConfig | null = biz.data ? { vatRegistered: !!biz.data.vat_registered, vatRateBps: biz.data.vat_rate_bps, scPwdDiscountBps: biz.data.sc_pwd_discount_bps, scPwdVatExempt: !!biz.data.sc_pwd_vat_exempt } : null;
  const totals = useMemo(() => {
    if (!tax || cart.length === 0) return null;
    try {
      return computeCart({ lines: cart.map((c) => c.line), scPwd: sc ? [sc] : [] }, tax);
    } catch {
      return null;
    }
  }, [cart, sc, tax]);

  const [picking, setPicking] = useState<any | null>(null);

  /** Products with sizes or add-ons open the picker first. Each combination is its own cart line. */
  const add = async (p: any) => {
    if (p.option_count > 0) {
      setPicking(await api(`/products/${p.id}`));
      return;
    }
    addLine(p);
  };
  const addPicked = (p: any, pick: Picked) => {
    setPicking(null);
    setCart((c) => [
      ...c,
      {
        product: { ...p, name: pick.label ? `${p.name} (${pick.label})` : p.name },
        line: { lineId: String(++lineSeq.current), productId: p.id, name: p.name, unitPrice: pick.unitPrice, quantity: 1, vatExempt: !!p.vat_exempt, modifierTotal: pick.modifiers.reduce((a, m) => a + m.price_delta, 0), variantId: pick.variant?.id, modifiers: pick.modifiers.map((m) => ({ modifierId: m.id, name: m.name, priceDelta: m.price_delta })) } as CartLine,
      },
    ]);
    attemptKey.current = null;
  };
  const addLine = (p: any) => {
    setCart((c) => {
      const i = c.findIndex((x) => x.product.id === p.id);
      if (i >= 0) return c.map((x, j) => (j === i ? { ...x, line: { ...x.line, quantity: x.line.quantity + 1 } } : x));
      return [...c, { product: p, line: { lineId: String(++lineSeq.current), productId: p.id, name: p.name, unitPrice: p.selling_price, quantity: 1, vatExempt: !!p.vat_exempt } }];
    });
    attemptKey.current = null;
  };
  const setQty = (lineId: string, q: number) => {
    setCart((c) => (q <= 0 ? c.filter((x) => x.line.lineId !== lineId) : c.map((x) => (x.line.lineId === lineId ? { ...x, line: { ...x.line, quantity: q } } : x))));
    attemptKey.current = null;
  };

  const tendered = payments.reduce((a, p) => a + p.amount, 0);
  const remaining = totals ? Math.max(0, totals.total - tendered) : 0;

  const addPayment = () => {
    setError(null);
    const v = toCentavos(amt);
    if (!v) return setError("Enter an amount");
    if (REFERENCE_REQUIRED.has(pm) && !ref.trim()) return setError(`${label(pm)} needs the reference number`);
    if (pm !== "cash" && v > remaining) return setError("Non-cash payment cannot be more than the balance");
    setPayments([...payments, { method: pm, amount: v, reference: ref.trim() || undefined }]);
    setRef("");
    setAmt("");
  };

  const charge = async () => {
    if (!totals || !deviceId) return;
    setBusy(true);
    setError(null);
    try {
      applyPayments(totals.total, payments);
      // One idempotency key per attempt: a retry after a timeout cannot double-record the sale.
      attemptKey.current ??= crypto.randomUUID();
      attemptDoc.current ??= (await api("/pos/doc-number", { body: { deviceId, docType: "SI" } })).docNumber as string;
      const docNumber = attemptDoc.current;
      const r = await api("/sales", {
        body: {
          idempotencyKey: attemptKey.current,
          branchId,
          deviceId,
          docNumber,
          channel,
          localCreatedAt: new Date().toISOString(),
          lines: cart.map((c) => ({ ...c.line })),
          scPwd: sc ? [sc] : undefined,
          clientTotal: totals.total,
          payments,
        },
      });
      setDone({ ...r, docNumber: r.docNumber });
      setCart([]);
      setSc(null);
      setPayments([]);
      setPayOpen(false);
      attemptKey.current = null;
      attemptDoc.current = null;
    } catch (e) {
      setError(`${(e as Error).message}. The sale was not recorded unless it appears in Sales.`);
    } finally {
      setBusy(false);
    }
  };

  if (!branchId) return <div><PageHeader title="Web POS" />{prompt}</div>;
  if (!deviceId)
    return (
      <div className="max-w-lg">
        <PageHeader title="Web POS" description="Each browser used as a POS is registered as a terminal so its receipts have their own numbers." />
        {can("devices.manage") ? <Button onClick={registerBrowser}>Register this browser as a terminal</Button> : <p className="text-sm">Ask the owner to sign in on this computer once and register it as a terminal.</p>}
      </div>
    );

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
      <div>
        <Input placeholder="Search or scan barcode" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && products.data?.items.length === 1) { void add(products.data.items[0]); setQ(""); } }} autoFocus />
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
          {products.data?.items.filter((p) => !p.is_ingredient).map((p) => (
            <button key={p.id} onClick={() => add(p)} className="rounded-lg border border-stone-200 bg-white p-3 text-left hover:border-emerald-700">
              {p.image_id && <img src={imageUrl(p.id, p.image_id)} alt="" loading="lazy" className="mb-2 aspect-square w-full rounded object-cover" />}
              <div className="font-medium">{p.name}</div>
              <div className="text-sm text-stone-600">{peso(p.selling_price)}</div>
            </button>
          ))}
        </div>
      </div>
      <Card title="Cart" actions={<Select value={channel} onChange={(e) => setChannel(e.target.value)} className="w-32">{["takeout", "dine_in", "delivery", "pickup"].map((c) => <option key={c} value={c}>{label(c)}</option>)}</Select>}>
        {cart.length === 0 && <p className="text-sm text-stone-500">Click a product to add it.</p>}
        {cart.map((c, i) => (
          <div key={c.line.lineId} className="flex items-center justify-between border-b border-stone-100 py-2 text-sm">
            <div>{c.product.name}<div className="text-xs text-stone-500">{peso(c.line.unitPrice)}</div></div>
            <div className="flex items-center gap-2">
              <button onClick={() => setQty(c.line.lineId, c.line.quantity - 1)} aria-label="Less">−</button>
              <span className="w-6 text-center">{c.line.quantity}</span>
              <button onClick={() => setQty(c.line.lineId, c.line.quantity + 1)} aria-label="More">+</button>
              <span className="w-20 text-right tabular-nums">{totals ? peso(totals.lines[i].net) : ""}</span>
            </div>
          </div>
        ))}
        {totals && (
          <div className="mt-3 space-y-1 text-sm">
            <div className="flex justify-between"><span>Subtotal</span><span>{peso(totals.grossSales)}</span></div>
            {totals.scPwdDiscount > 0 && <div className="flex justify-between"><span>SC/PWD (VAT removed + 20%)</span><span>-{peso(totals.scPwdDiscount + totals.scPwdVatRemoved)}</span></div>}
            {tax?.vatRegistered && <div className="flex justify-between text-stone-500"><span>VAT included</span><span>{peso(totals.vatAmount)}</span></div>}
            <div className="flex justify-between text-lg font-semibold"><span>Total</span><span>{peso(totals.total)}</span></div>
          </div>
        )}
        <div className="mt-4 flex flex-wrap gap-2">
          <Button variant="secondary" disabled={!cart.length} onClick={() => (sc ? setSc(null) : setScForm({ type: "SC", idNumber: "", name: "", party: 1 }))}>{sc ? "Remove SC/PWD" : "SC / PWD"}</Button>
          <Button className="flex-1" disabled={!totals} onClick={() => { setPayOpen(true); setAmt(totals ? (totals.total / 100).toFixed(2) : ""); }}>Charge {totals ? peso(totals.total) : ""}</Button>
        </div>
        {done && <p className="mt-4 rounded bg-emerald-50 p-2 text-sm">Saved {done.docNumber}. {done.change > 0 && <b>Change {peso(done.change)}</b>} <a className="underline" href={`/sales/${done.saleId}`}>View</a></p>}
      </Card>

      {picking && <OptionPicker product={picking} variants={picking.variants} modifiers={picking.modifiers} onClose={() => setPicking(null)} onPick={(pick) => addPicked(picking, pick)} />}

      <Modal open={!!scForm} title="Senior Citizen / PWD" onClose={() => setScForm(null)} footer={<Button disabled={!scForm?.idNumber} onClick={() => { setSc({ type: scForm!.type, idNumber: scForm!.idNumber, name: scForm!.name, share: 1 / scForm!.party }); setScForm(null); }}>Apply</Button>}>
        {scForm && (
          <>
            <Field label="Type"><Select value={scForm.type} onChange={(e) => setScForm({ ...scForm, type: e.target.value as "SC" | "PWD" })}><option value="SC">Senior Citizen</option><option value="PWD">PWD</option></Select></Field>
            <Field label="Name on ID"><Input value={scForm.name} onChange={(e) => setScForm({ ...scForm, name: e.target.value })} /></Field>
            <Field label="ID number"><Input value={scForm.idNumber} onChange={(e) => setScForm({ ...scForm, idNumber: e.target.value })} /></Field>
            <Field label="People sharing the order" hint="The discount covers their share only"><Input type="number" min={1} value={scForm.party} onChange={(e) => setScForm({ ...scForm, party: Math.max(1, Number(e.target.value)) })} /></Field>
          </>
        )}
      </Modal>

      <Modal open={payOpen} title={`Charge ${totals ? peso(totals.total) : ""}`} onClose={() => setPayOpen(false)} footer={<Button disabled={remaining > 0 || busy} onClick={charge}>{busy ? "Saving…" : "Complete sale"}</Button>}>
        <div className="grid grid-cols-3 gap-2">
          <Select value={pm} onChange={(e) => setPm(e.target.value as PaymentMethod)}>{PAYMENT_METHODS.map((m) => <option key={m} value={m}>{label(m)}</option>)}</Select>
          <Input inputMode="decimal" placeholder="Amount ₱" value={amt} onChange={(e) => setAmt(e.target.value)} />
          <Button variant="secondary" onClick={addPayment} disabled={remaining === 0}>Add</Button>
        </div>
        {REFERENCE_REQUIRED.has(pm) && <Input placeholder={`${label(pm)} reference number`} value={ref} onChange={(e) => setRef(e.target.value)} />}
        <ul className="text-sm">{payments.map((p, i) => <li key={i} className="flex justify-between"><span>{label(p.method)} {p.reference && `· ${p.reference}`}</span><span>{peso(p.amount)} <button onClick={() => setPayments(payments.filter((_, j) => j !== i))} aria-label="Remove">✕</button></span></li>)}</ul>
        <div className="flex justify-between text-sm"><span>Balance</span><b>{peso(remaining)}</b></div>
        {totals && tendered > totals.total && <div className="flex justify-between text-lg"><span>Change</span><b>{peso(tendered - totals.total)}</b></div>}
        <ErrorText>{error}</ErrorText>
      </Modal>
    </div>
  );
}

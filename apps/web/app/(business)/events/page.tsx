/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import { api, useApi } from "@/lib/api";
import { manilaToday, peso, toCentavos } from "@/lib/format";
import { useBranchRequired, useMe } from "@/components/me";
import { Badge, Button, Card, ErrorText, Field, Input, Modal, PageHeader, Select, Skeleton, Stat, useToast } from "@/components/ui";
import { LinePicker, linesBody, linesTotal, type PickLine } from "@/components/line-picker";

const TONE: Record<string, "neutral" | "good" | "warn" | "bad"> = { reserved: "warn", confirmed: "good", completed: "neutral", cancelled: "bad" };
const LABEL: Record<string, string> = { reserved: "Reserved", confirmed: "Confirmed", completed: "Done", cancelled: "Cancelled" };
const METHODS = ["cash", "gcash", "maya", "bank_transfer"];

/**
 * Event bookings for catering, function halls and cottages: a month calendar,
 * deposits, and the balance paid at the POS on the day.
 */
function Events() {
  const { branchId, prompt } = useBranchRequired();
  const { profile } = useMe();
  const isFreelance = profile.archetype === "freelance";
  const router = useRouter();
  const params = useSearchParams();
  const toast = useToast();
  const [month, setMonth] = useState(manilaToday().slice(0, 7));
  const cal = useApi<any>(`/event-bookings?month=${month}`);
  const upcoming = useApi<any>("/event-bookings");
  const [sel, setSel] = useState<string | null>(null);
  const one = useApi<any>(sel ? `/event-bookings/${sel}` : null);
  const [making, setMaking] = useState<string | null>(null);
  const [form, setForm] = useState({ name: "", contact: "", title: "", time: "", venue: "", pax: "", deposit: "", method: "cash" });
  const [lines, setLines] = useState<PickLine[]>([]);
  const [more, setMore] = useState({ amount: "", method: "cash" });
  const [error, setError] = useState<string | null>(null);
  const openParam = params.get("open");
  useEffect(() => { if (openParam) setSel(openParam); }, [openParam]);

  const days = useMemo(() => {
    const [y, m] = month.split("-").map(Number);
    const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
    const count = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return [...Array(first).fill(null), ...Array.from({ length: count }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`)];
  }, [month]);
  const byDay = useMemo(() => {
    const m: Record<string, any[]> = {};
    for (const b of cal.data?.bookings ?? []) (m[b.event_date] ??= []).push(b);
    return m;
  }, [cal.data]);
  const shift = (n: number) => { const [y, m] = month.split("-").map(Number); const d = new Date(Date.UTC(y, m - 1 + n, 1)); setMonth(d.toISOString().slice(0, 7)); };

  const save = async () => {
    setError(null);
    try {
      const r = await api("/event-bookings", { body: { branchId, customerName: form.name.trim(), contactNumber: form.contact.trim() || undefined, title: form.title.trim(), eventDate: making, eventTime: form.time || undefined, venue: form.venue || undefined, pax: form.pax ? Number(form.pax) : undefined, items: linesBody(lines), deposit: toCentavos(form.deposit) || undefined, depositMethod: toCentavos(form.deposit) ? form.method : undefined } });
      setMaking(null); setLines([]);
      cal.reload(); upcoming.reload();
      setSel(r.id);
    } catch (e) { setError((e as Error).message); }
  };
  const addDeposit = async () => {
    try { await api(`/event-bookings/${sel}`, { method: "PATCH", body: { addDeposit: toCentavos(more.amount), depositMethod: more.method } }); setMore({ amount: "", method: "cash" }); one.reload(); cal.reload(); upcoming.reload(); toast("Deposit added"); } catch (e) { toast((e as Error).message, true); }
  };
  const setStatus = async (s: string) => { try { await api(`/event-bookings/${sel}/status`, { body: { status: s } }); one.reload(); cal.reload(); upcoming.reload(); } catch (e) { toast((e as Error).message, true); } };
  const share = async (x: any) => {
    if (navigator.share) return navigator.share({ text: x.message }).catch(() => undefined);
    await navigator.clipboard?.writeText(x.message);
    toast("Confirmation message copied.");
  };

  if (prompt) return prompt;
  const x = one.data, t = upcoming.data?.totals;
  const today = manilaToday();
  return (
    <div className="space-y-4">
      <PageHeader title={profile.nav.events} description={isFreelance ? "Block shoot dates and gigs, record reservation down payments, and collect event-day balances." : "Catering, custom cakes, function halls and cottages. Tap a day to book."} actions={<Button onClick={() => { setMaking(today); setError(null); }}>New booking</Button>} />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Upcoming" value={t?.upcoming ?? "…"} />
        <Stat label="Deposits held" value={t ? peso(t.deposits_held) : "…"} />
        <Stat label="Balances to collect" value={t ? peso(t.balances) : "…"} />
      </div>
      <Card title={new Date(`${month}-01T00:00:00Z`).toLocaleDateString("en-PH", { month: "long", year: "numeric", timeZone: "UTC" })} actions={<div className="flex gap-2"><Button variant="secondary" onClick={() => shift(-1)} aria-label="Previous month">‹</Button><Button variant="secondary" onClick={() => shift(1)} aria-label="Next month">›</Button></div>}>
        <div className="grid grid-cols-7 gap-1 text-center text-xs text-stone-500">{["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => <div key={d}>{d}</div>)}</div>
        <div className="mt-1 grid grid-cols-7 gap-1">
          {days.map((d, i) => d === null ? <div key={i} /> : (
            <button key={d} onClick={() => (byDay[d]?.length ? setSel(byDay[d][0].id) : (setMaking(d), setError(null)))} className={`min-h-16 rounded-lg border p-1 text-left text-xs ${d === today ? "border-[#FC5E00]" : "border-stone-200"} ${d < today ? "bg-stone-50 text-stone-400" : "bg-white"}`}>
              <div className="font-semibold">{Number(d.slice(8))}</div>
              {(byDay[d] ?? []).slice(0, 2).map((b) => <div key={b.id} onClick={(e) => { e.stopPropagation(); setSel(b.id); }} className={`mt-0.5 truncate rounded px-1 ${b.status === "confirmed" ? "bg-emerald-100" : b.status === "cancelled" ? "bg-stone-100 line-through" : "bg-amber-100"}`}>{b.title}</div>)}
              {(byDay[d]?.length ?? 0) > 2 && <div>+{byDay[d].length - 2} more</div>}
            </button>
          ))}
        </div>
      </Card>
      <Card title="Coming up">
        {!upcoming.data ? <Skeleton className="h-20" /> : upcoming.data.bookings.length === 0 ? <p className="text-sm text-stone-600">No upcoming events.</p> : (
          <ul className="divide-y divide-stone-100">{upcoming.data.bookings.map((b: any) => <li key={b.id}><button onClick={() => setSel(b.id)} className="flex w-full items-center justify-between gap-2 py-2 text-left"><span><b>{b.event_date}</b> {b.event_time} · {b.title} · {b.customer_name}</span><span className="flex items-center gap-2 tabular-nums">{peso(b.balance)}<Badge tone={TONE[b.status]}>{LABEL[b.status]}</Badge></span></button></li>)}</ul>
        )}
      </Card>

      <Modal open={!!making} title={`New booking · ${making ?? ""}`} onClose={() => setMaking(null)} footer={<Button disabled={!form.name.trim() || !form.title.trim()} onClick={save}>Save booking</Button>}>
        <div className="grid grid-cols-2 gap-3">
          <Field label={isFreelance ? "Shoot or gig title" : "Event"}><Input autoFocus placeholder={isFreelance ? "Pre-nup + wedding day coverage" : "Birthday, 80 pax"} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></Field>
          <Field label="Date"><Input type="date" value={making ?? ""} onChange={(e) => setMaking(e.target.value)} /></Field>
          <Field label={profile.terms.customerSingular}><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          <Field label="Mobile number"><Input inputMode="tel" value={form.contact} onChange={(e) => setForm({ ...form, contact: e.target.value })} /></Field>
          <Field label="Time"><Input placeholder="11:00 AM" value={form.time} onChange={(e) => setForm({ ...form, time: e.target.value })} /></Field>
          <Field label="Venue"><Input value={form.venue} onChange={(e) => setForm({ ...form, venue: e.target.value })} /></Field>
          <Field label="Guests"><Input inputMode="numeric" value={form.pax} onChange={(e) => setForm({ ...form, pax: e.target.value })} /></Field>
        </div>
        <LinePicker lines={lines} setLines={setLines} />
        <p className="text-right font-semibold tabular-nums">Total {peso(linesTotal(lines))}</p>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Deposit now (₱)"><Input inputMode="decimal" value={form.deposit} onChange={(e) => setForm({ ...form, deposit: e.target.value })} /></Field>
          <Field label="Paid by"><Select value={form.method} onChange={(e) => setForm({ ...form, method: e.target.value })}>{METHODS.map((m) => <option key={m} value={m}>{m.replace(/_/g, " ")}</option>)}</Select></Field>
        </div>
        <ErrorText>{error}</ErrorText>
      </Modal>

      <Modal open={!!sel} title={x ? `${x.number} · ${x.title}` : "Booking"} onClose={() => setSel(null)} footer={x && (
        <>
          <Button variant="secondary" onClick={() => window.open(`/events/${x.id}/slip`, "_blank")}>Print confirmation</Button>
          <Button variant="secondary" onClick={() => share(x)}>Send confirmation</Button>
          {["reserved", "confirmed"].includes(x.status) && <Button onClick={() => router.push(`/pos?booking=${x.id}`)}>Charge balance</Button>}
        </>
      )}>
        {!x ? <Skeleton className="h-40" /> : (
          <>
            <div className="flex items-center justify-between"><span>{x.event_date} {x.event_time} {x.venue ? `· ${x.venue}` : ""}{x.pax ? ` · ${x.pax} guests` : ""}</span><Badge tone={TONE[x.status]}>{LABEL[x.status]}</Badge></div>
            <div className="text-sm">{x.customer_name}{x.contact_number ? ` · ${x.contact_number}` : ""}</div>
            {x.sameDay.length > 0 && <p className="rounded-lg bg-amber-50 p-2 text-sm">Same day: {x.sameDay.map((s: any) => `${s.title}${s.event_time ? ` (${s.event_time})` : ""}`).join(", ")}</p>}
            <ul className="text-sm">{x.items.map((i: any, k: number) => <li key={k} className="flex justify-between"><span>{i.name} × {i.quantity}</span><span className="tabular-nums">{peso(Math.round(i.unitPrice * i.quantity))}</span></li>)}</ul>
            <div className="text-sm tabular-nums"><div className="flex justify-between"><span>Total</span><span>{peso(x.total)}</span></div><div className="flex justify-between"><span>Deposit</span><span>{peso(x.deposit_paid)}</span></div><div className="flex justify-between font-semibold"><span>Balance</span><span>{peso(x.balance)}</span></div></div>
            {["reserved", "confirmed"].includes(x.status) && (
              <>
                <div className="flex items-end gap-2">
                  <Field label="Add deposit (₱)"><Input inputMode="decimal" value={more.amount} onChange={(e) => setMore({ ...more, amount: e.target.value })} /></Field>
                  <Select value={more.method} onChange={(e) => setMore({ ...more, method: e.target.value })}>{METHODS.map((m) => <option key={m} value={m}>{m.replace(/_/g, " ")}</option>)}</Select>
                  <Button variant="secondary" disabled={!toCentavos(more.amount)} onClick={addDeposit}>Add</Button>
                </div>
                <div className="flex gap-2">
                  {x.status === "reserved" && <Button variant="ghost" onClick={() => setStatus("confirmed")}>Mark confirmed</Button>}
                  <Button variant="ghost" onClick={() => { if (confirm("Cancel this booking? Refund any deposit separately.")) void setStatus("cancelled"); }}>Cancel booking</Button>
                </div>
              </>
            )}
          </>
        )}
      </Modal>
    </div>
  );
}

export default function Page() {
  return <Suspense><Events /></Suspense>;
}

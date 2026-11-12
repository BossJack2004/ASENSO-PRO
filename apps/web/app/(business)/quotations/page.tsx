/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { api, qs, useApi } from "@/lib/api";
import { manilaToday, manilaTime, peso, toCentavos } from "@/lib/format";
import { useBranchRequired, useMe } from "@/components/me";
import { Badge, Button, ErrorText, Field, Input, Modal, PageHeader, Skeleton, Stat, Table, useToast } from "@/components/ui";
import { LinePicker, linesBody, linesTotal, type PickLine } from "@/components/line-picker";

const TONE: Record<string, "neutral" | "good" | "warn" | "bad"> = { draft: "neutral", sent: "warn", accepted: "good", declined: "bad", converted: "neutral", cancelled: "bad", expired: "bad" };

/**
 * Quotations for hardware, catering, printing and repairs. Send a link the
 * customer can accept, then sell it, make a job order, or book the event.
 */
function Quotations() {
  const { branchId, prompt } = useBranchRequired();
  const { modules, profile } = useMe();
  const isFreelance = profile.archetype === "freelance";
  const router = useRouter();
  const params = useSearchParams();
  const toast = useToast();
  const [status, setStatus] = useState("open");
  const [q, setQ] = useState("");
  const list = useApi<any>(`/quotations${qs({ status, q: q || undefined })}`);
  const [sel, setSel] = useState<string | null>(null);
  const one = useApi<any>(sel ? `/quotations/${sel}` : null);
  const [making, setMaking] = useState(false);
  const [form, setForm] = useState({ name: "", contact: "", email: "", valid: manilaToday(15), discount: "", terms: profile.terms.defaultQuoteTerms, notes: "" });
  const [lines, setLines] = useState<PickLine[]>([]);
  const [book, setBook] = useState<{ title: string; date: string; time: string; venue: string; pax: string; deposit: string; method: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const openParam = params.get("open");
  useEffect(() => { if (openParam) setSel(openParam); }, [openParam]);

  const save = async () => {
    setError(null);
    if (!form.name.trim()) return setError("Type the customer's name");
    if (!lines.length) return setError("Add at least one item");
    try {
      const r = await api("/quotations", { body: { branchId, customerName: form.name.trim(), contactNumber: form.contact.trim() || undefined, email: form.email.trim() || undefined, items: linesBody(lines), discount: toCentavos(form.discount) || undefined, validUntil: form.valid || undefined, terms: form.terms.trim() || undefined, notes: form.notes.trim() || undefined } });
      setMaking(false);
      setLines([]);
      list.reload();
      setSel(r.id);
      toast(`${r.number} saved`);
    } catch (e) { setError((e as Error).message); }
  };
  const send = async (x: any) => {
    if (x.status === "draft") await api(`/quotations/${x.id}/status`, { body: { status: "sent" } });
    if (navigator.share) await navigator.share({ text: x.message }).catch(() => undefined);
    else { await navigator.clipboard?.writeText(x.message); toast("Message with the link copied. Paste it in a text, Viber or email."); }
    one.reload(); list.reload();
  };
  const setStat = async (s: string) => { try { await api(`/quotations/${sel}/status`, { body: { status: s } }); one.reload(); list.reload(); } catch (e) { toast((e as Error).message, true); } };
  const toJob = async () => {
    try { const r = await api(`/quotations/${sel}/to-job-order`, { body: {} }); toast(`${r.number} created`); router.push(`/job-orders?open=${r.jobOrderId}`); } catch (e) { toast((e as Error).message, true); }
  };
  const toBooking = async () => {
    if (!book) return;
    try {
      const r = await api(`/quotations/${sel}/to-booking`, { body: { title: book.title, eventDate: book.date, eventTime: book.time || undefined, venue: book.venue || undefined, pax: book.pax ? Number(book.pax) : undefined, deposit: toCentavos(book.deposit) || undefined, depositMethod: toCentavos(book.deposit) ? book.method : undefined } });
      router.push(`/events?open=${r.id}`);
    } catch (e) { setError((e as Error).message); }
  };

  if (prompt) return prompt;
  const d = list.data, x = one.data;
  const open = x && ["draft", "sent", "accepted"].includes(x.status) && x.shown_status !== "expired";
  return (
    <div className="space-y-4">
      <PageHeader title={profile.nav.quotations} description={isFreelance ? "Send a client proposal link they can approve online, then convert it into a project or invoice." : "Send a quote the customer can accept online, then sell it or schedule the work."} actions={<Button onClick={() => { setForm((prev) => ({ ...prev, terms: prev.terms || profile.terms.defaultQuoteTerms })); setMaking(true); setError(null); }}>{isFreelance ? "New proposal" : "New quotation"}</Button>} />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Waiting for answer" value={d ? peso(d.totals.pending) : "…"} />
        <Stat label="Accepted, not yet billed" value={d ? peso(d.totals.accepted) : "…"} note={d ? `${d.totals.accepted_count ?? 0} approved` : undefined} />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {[["open", "Open"], ["accepted", "Accepted"], ["converted", "Done"], ["declined", "Declined"], ["all", "All"]].map(([id, label]) => <button key={id} onClick={() => setStatus(id)} className={`rounded-full px-3 py-1.5 text-sm ${status === id ? "bg-navy text-white" : "border border-stone-300"}`}>{label}</button>)}
        <Input className="w-full md:ml-auto md:w-72" placeholder="Number, name or phone" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <Table rows={d?.quotations} onRowClick={(r: any) => setSel(r.id)} empty={`No ${profile.nav.quotations.toLowerCase()} here.`} columns={[
        { key: "number", header: isFreelance ? "Proposal" : "Quote" },
        { key: "customer_name", header: profile.terms.customerSingular },
        { key: "total", header: "Total", align: "right", render: (r: any) => peso(r.total) },
        { key: "status_label", header: "Status", render: (r: any) => <Badge tone={TONE[r.shown_status]}>{r.status_label}</Badge> },
        { key: "valid_until", header: "Valid until" },
      ]} />

      <Modal open={making} title={isFreelance ? "New proposal" : "New quotation"} onClose={() => setMaking(false)} footer={<Button onClick={save}>{isFreelance ? "Save proposal" : "Save quotation"}</Button>}>
        <div className="grid grid-cols-2 gap-3">
          <Field label={profile.terms.customerSingular}><Input autoFocus value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          <Field label="Mobile number"><Input inputMode="tel" value={form.contact} onChange={(e) => setForm({ ...form, contact: e.target.value })} /></Field>
          <Field label="Email"><Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
          <Field label="Valid until"><Input type="date" value={form.valid} onChange={(e) => setForm({ ...form, valid: e.target.value })} /></Field>
        </div>
        <LinePicker lines={lines} setLines={setLines} />
        <div className="grid grid-cols-2 gap-3">
          <Field label="Discount (₱)"><Input inputMode="decimal" value={form.discount} onChange={(e) => setForm({ ...form, discount: e.target.value })} /></Field>
          <div className="self-end text-right font-semibold tabular-nums">Total {peso(Math.max(0, linesTotal(lines) - (toCentavos(form.discount) ?? 0)))}</div>
        </div>
        <Field label="Terms"><Input value={form.terms} onChange={(e) => setForm({ ...form, terms: e.target.value })} /></Field>
        <Field label="Notes for the customer"><Input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></Field>
        <ErrorText>{error}</ErrorText>
      </Modal>

      <Modal open={!!sel} title={x ? `${x.number} · ${x.customer_name}` : (isFreelance ? "Proposal" : "Quotation")} onClose={() => { setSel(null); setBook(null); }} footer={x && (
        <>
          <Button variant="secondary" onClick={() => window.open(`/quotations/${x.id}/print`, "_blank")}>Print or PDF</Button>
          {open && <Button variant="secondary" onClick={() => send(x)}>Send link</Button>}
          {open && <Button onClick={() => router.push(`/pos?quote=${x.id}`)}>{isFreelance ? "Invoice now" : "Sell now"}</Button>}
        </>
      )}>
        {!x ? <Skeleton className="h-40" /> : (
          <>
            <div className="flex items-center justify-between"><Badge tone={TONE[x.shown_status]}>{x.status_label}</Badge><span className="text-sm text-stone-500">{x.valid_until ? `Valid until ${x.valid_until}` : ""}</span></div>
            {x.accepted_at && <p className="text-sm">Accepted {manilaTime(x.accepted_at)}{x.accepted_name ? ` by ${x.accepted_name}` : ""}</p>}
            <ul className="text-sm">{x.items.map((i: any, k: number) => <li key={k} className="flex justify-between gap-2"><span>{i.name} × {i.quantity}</span><span className="tabular-nums">{peso(Math.round(i.unitPrice * i.quantity))}</span></li>)}</ul>
            <div className="text-sm tabular-nums">{x.discount > 0 && <div className="flex justify-between"><span>Discount</span><span>−{peso(x.discount)}</span></div>}<div className="flex justify-between font-semibold"><span>Total</span><span>{peso(x.total)}</span></div></div>
            {open && (
              <div className="flex flex-wrap gap-2">
                {x.status !== "accepted" && <Button variant="ghost" onClick={() => setStat("accepted")}>Mark accepted</Button>}
                <Button variant="ghost" onClick={() => setStat("declined")}>Declined</Button>
                {modules.includes("job_orders") && <Button variant="ghost" onClick={toJob}>{isFreelance ? "Start project" : "Make job order"}</Button>}
                {modules.includes("event_bookings") && <Button variant="ghost" onClick={() => setBook({ title: "", date: "", time: "", venue: "", pax: "", deposit: "", method: isFreelance ? "bank_transfer" : "cash" })}>{isFreelance ? "Schedule shoot / gig" : "Book the event"}</Button>}
              </div>
            )}
            {book && (
              <div className="space-y-2 rounded-xl border border-stone-200 p-3">
                <div className="grid grid-cols-2 gap-2">
                  <Field label="Event"><Input placeholder="Debut, 150 pax" value={book.title} onChange={(e) => setBook({ ...book, title: e.target.value })} /></Field>
                  <Field label="Date"><Input type="date" value={book.date} onChange={(e) => setBook({ ...book, date: e.target.value })} /></Field>
                  <Field label="Time"><Input placeholder="6:00 PM" value={book.time} onChange={(e) => setBook({ ...book, time: e.target.value })} /></Field>
                  <Field label="Venue"><Input value={book.venue} onChange={(e) => setBook({ ...book, venue: e.target.value })} /></Field>
                  <Field label="Guests"><Input inputMode="numeric" value={book.pax} onChange={(e) => setBook({ ...book, pax: e.target.value })} /></Field>
                  <Field label="Deposit now (₱)"><Input inputMode="decimal" value={book.deposit} onChange={(e) => setBook({ ...book, deposit: e.target.value })} /></Field>
                </div>
                <Button disabled={!book.title || !book.date} onClick={toBooking}>Save booking</Button>
              </div>
            )}
            <ErrorText>{error}</ErrorText>
          </>
        )}
      </Modal>
    </div>
  );
}

export default function Page() {
  return <Suspense><Quotations /></Suspense>;
}

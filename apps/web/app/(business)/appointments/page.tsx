/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, useApi, qs } from "@/lib/api";
import { label, manilaToday, peso } from "@/lib/format";
import { useBranchRequired, useMe } from "@/components/me";
import { Badge, Button, Card, ErrorText, Field, Input, Modal, PageHeader, Select, statusTone, useToast } from "@/components/ui";

const HOURS = Array.from({ length: 13 }, (_, i) => i + 8); // 8 AM to 8 PM
const manilaHM = (iso: string) => new Date(iso).toLocaleTimeString("en-PH", { timeZone: "Asia/Manila", hour: "numeric", minute: "2-digit" });
const NEXT: Record<string, string[]> = { booked: ["confirmed", "arrived", "cancelled", "no_show"], confirmed: ["arrived", "cancelled", "no_show"], arrived: ["in_service"], in_service: [] };

/** Day view per staff member. Bookings for the same person cannot overlap. */
export default function AppointmentsPage() {
  const { branchId, prompt } = useBranchRequired();
  const { profile } = useMe();
  const isFreelance = profile.archetype === "freelance";
  const router = useRouter();
  const toast = useToast();
  const [day, setDay] = useState(manilaToday());
  const list = useApi<any[]>(branchId ? `/appointments${qs({ branchId, date: day })}` : null);
  const staff = useApi<any[]>(branchId ? `/staff/directory${qs({ branchId })}` : null);
  const services = useApi<{ items: any[] }>("/products?limit=500");
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ serviceId: "", staffId: "", customerName: "", customerPhone: "", time: "10:00", notes: "" });
  const [sel, setSel] = useState<any | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!branchId) return <div><PageHeader title={profile.nav.appointments} />{prompt}</div>;
  const svc = (services.data?.items ?? []).filter((p) => p.is_service);

  const book = async () => {
    setError(null);
    try {
      await api("/appointments", { body: { branchId, serviceId: f.serviceId, staffId: f.staffId || undefined, customerName: f.customerName, customerPhone: f.customerPhone || undefined, notes: f.notes || undefined, startAt: new Date(`${day}T${f.time}:00+08:00`).toISOString() } });
      setOpen(false);
      list.reload();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const setStatus = async (status: string) => {
    try {
      await api(`/appointments/${sel.id}`, { method: "PATCH", body: { status } });
      setSel(null);
      list.reload();
    } catch (e) {
      toast((e as Error).message, true);
    }
  };
  /** Opens the POS with the service and stylist filled in; the POS marks the appointment done after payment. */
  const checkout = () => router.push(`/pos?appointment=${sel.id}`);

  const columns = [{ id: "", full_name: "Unassigned" }, ...(staff.data ?? [])];
  const byStaff = (sid: string) => (list.data ?? []).filter((a) => (a.staff_id ?? "") === sid);

  return (
    <div className="space-y-6">
      <PageHeader title={profile.nav.appointments} actions={<><Input type="date" value={day} onChange={(e) => setDay(e.target.value)} className="w-40" /><Button onClick={() => (setOpen(true), setError(null))} disabled={!svc.length}>Book</Button></>} />
      {svc.length === 0 && <p className="rounded bg-amber-50 p-2 text-sm text-amber-900">Add a service in {profile.nav.products} with a duration to book slots here.</p>}
      <div className="overflow-x-auto">
        <div className="grid min-w-[640px] gap-3" style={{ gridTemplateColumns: `4rem repeat(${columns.length}, minmax(10rem, 1fr))` }}>
          <div />
          {columns.map((c) => <div key={c.id} className="text-sm font-semibold">{c.full_name}</div>)}
          {HOURS.map((h) => (
            <div key={h} className="contents">
              <div className="border-t border-stone-200 pt-1 text-xs text-stone-500">{h > 12 ? h - 12 : h} {h >= 12 ? "PM" : "AM"}</div>
              {columns.map((c) => (
                <div key={c.id} className="min-h-12 space-y-1 border-t border-stone-200 pt-1">
                  {byStaff(c.id).filter((a) => Number(new Date(a.start_at).toLocaleString("en-US", { timeZone: "Asia/Manila", hour: "numeric", hour12: false })) === h).map((a) => (
                    <button key={a.id} onClick={() => setSel(a)} className="block w-full rounded bg-emerald-50 p-1 text-left text-xs hover:bg-emerald-100">
                      <b>{manilaHM(a.start_at)}</b> {a.customer_name}<br />
                      {a.service_name} <Badge tone={statusTone(a.status)}>{label(a.status)}</Badge>
                    </button>
                  ))}
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>

      <Modal open={open} title={`Book for ${day}`} onClose={() => setOpen(false)} footer={<Button onClick={book} disabled={!f.serviceId || !f.customerName}>Book</Button>}>
        <Field label="Service"><Select value={f.serviceId} onChange={(e) => setF({ ...f, serviceId: e.target.value })}><option value="">Choose…</option>{svc.map((s) => <option key={s.id} value={s.id}>{s.name} · {s.duration_min ?? 60} min · {peso(s.selling_price)}</option>)}</Select></Field>
        <Field label="With"><Select value={f.staffId} onChange={(e) => setF({ ...f, staffId: e.target.value })}><option value="">Anyone available</option>{staff.data?.map((s) => <option key={s.id} value={s.id}>{s.full_name}</option>)}</Select></Field>
        <Field label="Time"><Input type="time" step={900} value={f.time} onChange={(e) => setF({ ...f, time: e.target.value })} /></Field>
        <Field label={`${profile.terms.customerSingular} name`}><Input value={f.customerName} onChange={(e) => setF({ ...f, customerName: e.target.value })} /></Field>
        <Field label="Phone"><Input value={f.customerPhone} onChange={(e) => setF({ ...f, customerPhone: e.target.value })} /></Field>
        <Field label="Notes"><Input value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
        <ErrorText>{error}</ErrorText>
      </Modal>

      <Modal open={!!sel} title={`${sel?.customer_name ?? ""} · ${sel ? manilaHM(sel.start_at) : ""}`} onClose={() => setSel(null)} footer={<>{(NEXT[sel?.status] ?? []).map((s) => <Button key={s} variant={s === "cancelled" || s === "no_show" ? "ghost" : "secondary"} onClick={() => setStatus(s)}>{label(s)}</Button>)}{sel && !["done", "cancelled", "no_show"].includes(sel.status) && <Button onClick={checkout}>{isFreelance ? "Issue invoice" : "Check out"}</Button>}</>}>
        {sel && <p className="text-sm">{sel.service_name} with {sel.staff_name ?? "anyone"} · {peso(sel.service_price)}{sel.customer_phone && ` · ${sel.customer_phone}`}{sel.notes && <><br />{sel.notes}</>}</p>}
      </Modal>
    </div>
  );
}

/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import { parseCode } from "@precodes/core";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { api, qs, useApi } from "@/lib/api";
import { manilaTime, peso, toCentavos } from "@/lib/format";
import { useBranchRequired, useMe } from "@/components/me";
import { Badge, Button, Card, ErrorText, Field, Input, Modal, PageHeader, Select, Skeleton, Stat, Table, useToast } from "@/components/ui";

const TONE: Record<string, "neutral" | "good" | "warn" | "bad"> = { active: "good", pending_payment: "warn", not_started: "neutral", expired: "bad", used_up: "bad", cancelled: "bad" };
const FILTERS = [["active", "Active"], ["expiring", "Ending in 3 days"], ["expired", "Expired"], ["pending", "Not paid yet"], ["all", "All"]] as const;

/**
 * Members for gyms and studios: passes with a QR, check-in at the front desk,
 * renewals through the POS so every payment gets an official receipt.
 */
function Members() {
  const { branchId, prompt } = useBranchRequired();
  const { can, profile } = useMe();
  const isFreelance = profile.archetype === "freelance";
  const router = useRouter();
  const params = useSearchParams();
  const toast = useToast();
  const [filter, setFilter] = useState("active");
  const [q, setQ] = useState("");
  const list = useApi<any>(`/memberships${qs({ filter, q: q || undefined })}`);
  const plans = useApi<any[]>("/membership-plans");
  const [sel, setSel] = useState<string | null>(null);
  const one = useApi<any>(sel ? `/memberships/${sel}` : null);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ name: "", contact: "", planId: "" });
  const [planForm, setPlanForm] = useState<{ id?: string; name: string; days: string; price: string; visits: string } | null>(null);
  const [desk, setDesk] = useState("");
  const [error, setError] = useState<string | null>(null);
  const openParam = params.get("open");
  useEffect(() => { if (openParam) setSel(openParam); }, [openParam]);

  const checkIn = async (id: string, again = false) => {
    try {
      const r = await api(`/memberships/${id}/checkin`, { body: { branchId, again } });
      toast(`Checked in. ${r.state_label}.`);
      list.reload(); one.reload();
    } catch (e: any) {
      if (e.code === "already_checked_in" && confirm(`${e.message} Check in again?`)) return checkIn(id, true);
      toast(e.message, true);
    }
  };
  // Front desk box: a scanner types the pass code here.
  const deskScan = async () => {
    const c = parseCode(desk);
    setDesk("");
    if (!c || c.kind !== "membership") return toast("Scan a member pass", true);
    try {
      const r = await api(`/codes/${c.code}`);
      setSel(r.id);
      if (r.record.can_check_in) await checkIn(r.id);
      else toast(r.title, true);
    } catch (e) { toast((e as Error).message, true); }
  };
  const add = async () => {
    setError(null);
    try {
      const m = await api("/memberships", { body: { branchId, planId: form.planId || plans.data?.[0]?.id, memberName: form.name.trim(), contactNumber: form.contact.trim() || undefined } });
      setAdding(false);
      router.push(`/pos?membership=${m.id}`);
    } catch (e) { setError((e as Error).message); }
  };
  const renew = async (planId?: string) => {
    try {
      await api(`/memberships/${sel}/renew`, { body: { planId } });
      router.push(`/pos?membership=${sel}`);
    } catch (e) { toast((e as Error).message, true); }
  };
  const remind = async (m: any) => {
    if (navigator.share) return navigator.share({ text: m.reminder }).catch(() => undefined);
    await navigator.clipboard?.writeText(m.reminder);
    if (m.contact_number) window.open(`sms:${m.contact_number.replace(/[^\d+]/g, "")}?body=${encodeURIComponent(m.reminder)}`);
    toast("Message copied. Paste it in a text or Viber message.");
  };
  const savePlan = async () => {
    if (!planForm) return;
    try {
      const body = { name: planForm.name.trim(), days: Number(planForm.days), price: toCentavos(planForm.price) ?? 0, visits: planForm.visits ? Number(planForm.visits) : undefined };
      if (planForm.id) await api(`/membership-plans/${planForm.id}`, { method: "PATCH", body });
      else await api("/membership-plans", { body });
      setPlanForm(null);
      plans.reload();
    } catch (e) { toast((e as Error).message, true); }
  };

  if (prompt) return prompt;
  const d = list.data, m = one.data;
  return (
    <div className="space-y-4">
      <PageHeader title={profile.nav.members} description={isFreelance ? "Monthly retainers and prepaid hour packs. Renewals issue a sequential client invoice." : "Passes with a QR, check-in, and renewals."} actions={<Button disabled={!plans.data?.length} onClick={() => { setAdding(true); setError(null); }}>{profile.terms.memberNewLabel}</Button>} />
      {!isFreelance && (
        <form onSubmit={(e) => { e.preventDefault(); void deskScan(); }} className="flex gap-2">
          <Input autoFocus placeholder="Front desk: scan a member pass to check in" value={desk} onChange={(e) => setDesk(e.target.value)} />
          <Button type="submit" variant="secondary">Check in</Button>
        </form>
      )}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label={isFreelance ? "Active retainers" : "Active members"} value={d?.counts.active ?? "…"} />
        <Stat label="Ending in 3 days" value={d?.counts.expiring ?? "…"} note="Send a reminder" />
        <Stat label="Expired" value={d?.counts.expired ?? "…"} />
        <Stat label={isFreelance ? "Sessions logged today" : "Check-ins today"} value={d?.counts.checkinsToday ?? "…"} />
      </div>
      <Card title={isFreelance ? "Retainer & hour plans" : "Plans"} actions={can("products.manage") && <Button variant="secondary" onClick={() => setPlanForm({ name: "", days: "30", price: "", visits: "" })}>Add plan</Button>}>
        {!plans.data ? <Skeleton className="h-12" /> : plans.data.length === 0 ? <p className="text-sm text-stone-600">{profile.terms.memberPlanHint}</p> : (
          <ul className="flex flex-wrap gap-2">{plans.data.map((p) => <li key={p.id}><button onClick={() => can("products.manage") && setPlanForm({ id: p.id, name: p.name, days: String(p.days), price: String(p.price / 100), visits: p.visits ? String(p.visits) : "" })} className="rounded-xl border border-stone-200 bg-white px-3 py-2 text-left text-sm"><b>{p.name}</b> · {p.days} days{p.visits ? ` · ${p.visits} ${isFreelance ? "sessions/hrs" : "visits"}` : ""} · {peso(p.price)} · {p.active_members} active</button></li>)}</ul>
        )}
      </Card>
      <div className="flex flex-wrap items-center gap-2">
        {FILTERS.map(([id, label]) => <button key={id} onClick={() => setFilter(id)} className={`rounded-full px-3 py-1.5 text-sm ${filter === id ? "bg-navy text-white" : "border border-stone-300"}`}>{label}</button>)}
        <Input className="w-full md:ml-auto md:w-72" placeholder="Number, name or phone" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <Table rows={d?.members} onRowClick={(r: any) => setSel(r.id)} empty={`No ${profile.nav.members.toLowerCase()} here.`} columns={[
        { key: "number", header: isFreelance ? "ID" : "Pass" },
        { key: "member_name", header: profile.terms.customerSingular },
        { key: "plan_name", header: "Plan" },
        { key: "state_label", header: "Status", render: (r: any) => <Badge tone={TONE[r.state]}>{r.state_label}</Badge> },
        { key: "ends_on", header: "Ends" },
        { key: "last_checkin", header: isFreelance ? "Last session" : "Last visit", render: (r: any) => (r.last_checkin ? manilaTime(r.last_checkin) : "–") },
      ]} />

      <Modal open={adding} title={profile.terms.memberNewLabel} onClose={() => setAdding(false)} footer={<Button disabled={!form.name.trim()} onClick={add}>Continue to {isFreelance ? "invoice" : "payment"}</Button>}>
        <Field label={`${profile.terms.customerSingular} name`}><Input autoFocus value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
        <Field label="Mobile number" hint="For renewal reminders"><Input inputMode="tel" value={form.contact} onChange={(e) => setForm({ ...form, contact: e.target.value })} /></Field>
        <Field label="Plan"><Select value={form.planId || plans.data?.[0]?.id} onChange={(e) => setForm({ ...form, planId: e.target.value })}>{plans.data?.filter((p) => p.active).map((p) => <option key={p.id} value={p.id}>{p.name} · {peso(p.price)}</option>)}</Select></Field>
        <p className="text-sm text-stone-600">{isFreelance ? "The retainer period activates once invoiced." : "The pass starts once paid at the POS. The official receipt prints as usual."}</p>
        <ErrorText>{error}</ErrorText>
      </Modal>

      <Modal open={!!sel} title={m ? `${m.member_name} · ${m.number}` : "Member"} onClose={() => setSel(null)} footer={m && (
        <>
          <Button variant="secondary" onClick={() => window.open(`/members/${m.id}/pass`, "_blank")}>Print pass</Button>
          {m.status !== "cancelled" && <Button variant="secondary" onClick={() => renew()}>Renew</Button>}
          {m.can_check_in && <Button onClick={() => checkIn(m.id)}>Check in</Button>}
        </>
      )}>
        {!m ? <Skeleton className="h-32" /> : (
          <>
            <div className="flex items-center justify-between"><span>{m.plan_name}</span><Badge tone={TONE[m.state]}>{m.state_label}</Badge></div>
            {m.starts_on && <p className="text-sm">Valid {m.starts_on} to {m.ends_on}{m.visits_left !== null ? ` · ${m.visits_left} visits left` : ""}</p>}
            {m.state === "pending_payment" && <Button onClick={() => router.push(`/pos?membership=${m.id}`)}>Charge {peso(m.plan_price)}</Button>}
            <div className="flex flex-wrap gap-2">
              {m.contact_number && <Button variant="ghost" onClick={() => remind(m)}>Send reminder</Button>}
              {(plans.data ?? []).filter((p) => p.active && p.id !== m.plan_id).map((p) => <Button key={p.id} variant="ghost" onClick={() => renew(p.id)}>Switch to {p.name}</Button>)}
              {m.status !== "cancelled" && <Button variant="ghost" onClick={async () => { if (confirm("Cancel this membership?")) { await api(`/memberships/${m.id}/cancel`, { body: {} }); one.reload(); list.reload(); } }}>Cancel membership</Button>}
            </div>
            <b className="text-sm">Recent visits</b>
            <ul className="text-sm">{m.checkins.length ? m.checkins.slice(0, 10).map((c: any, i: number) => <li key={i}>{manilaTime(c.created_at)}{c.by_user ? ` · ${c.by_user}` : ""}</li>) : <li className="text-stone-500">No visits yet</li>}</ul>
            <b className="text-sm">Payments</b>
            <ul className="text-sm">{m.periods.map((p: any, i: number) => <li key={i}>{p.starts_on} to {p.ends_on}{p.sale_id ? <> · <a className="underline" href={`/sales/${p.sale_id}`}>receipt</a></> : null}</li>)}</ul>
          </>
        )}
      </Modal>

      <Modal open={!!planForm} title={planForm?.id ? "Edit plan" : "Add plan"} onClose={() => setPlanForm(null)} footer={<Button onClick={savePlan}>Save</Button>}>
        {planForm && (
          <div className="grid grid-cols-2 gap-3">
            <Field label="Name"><Input value={planForm.name} placeholder="Monthly" onChange={(e) => setPlanForm({ ...planForm, name: e.target.value })} /></Field>
            <Field label="Price (₱)"><Input inputMode="decimal" value={planForm.price} onChange={(e) => setPlanForm({ ...planForm, price: e.target.value })} /></Field>
            <Field label="Days valid"><Input inputMode="numeric" value={planForm.days} onChange={(e) => setPlanForm({ ...planForm, days: e.target.value })} /></Field>
            {!planForm.id && <Field label="Visits" hint="Leave empty for unlimited"><Input inputMode="numeric" value={planForm.visits} onChange={(e) => setPlanForm({ ...planForm, visits: e.target.value })} /></Field>}
          </div>
        )}
      </Modal>
    </div>
  );
}

export default function Page() {
  return <Suspense><Members /></Suspense>;
}

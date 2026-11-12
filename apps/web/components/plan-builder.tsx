"use client";

import { ADDONS, PLANS, TOOL_MODULES, MODULES, type AddonCode, type Period, type PlanCode } from "@precodes/core";
import { useEffect, useMemo, useState } from "react";
import { api, useApi } from "@/lib/api";
import { peso } from "@/lib/format";
import { Badge, Button, ErrorText, Skeleton, useToast } from "@/components/ui";

type Sellable = Exclude<PlanCode, "custom">;
const NAMES: Record<string, string> = Object.fromEntries([...MODULES, ...TOOL_MODULES].map((m) => [m.id, m.label]));
const HIGHLIGHTS: Record<Sellable, string[]> = {
  libre: ["Point of sale and receipts", "Products and basic stock", "30 days of sales history"],
  tindahan: ["Everything in Libre", "Expenses and owner dashboard", "Barcodes, sizes, add-ons, wholesale"],
  negosyo: ["Everything in Tindahan", "Tables, kitchen screen, bookings, rooms", "Staff schedules, attendance, leave"],
  asenso: ["Everything in Negosyo", "Payroll, taxes, price calculator", "Supplier orders, branch transfers, own brand"],
  pro: ["Everything in Asenso", "GrabFood and foodpanda inbox", "Unlimited users, priority support"],
};

/**
 * Pick a plan and add-ons and see the price right away. Works during the
 * trial, on a paid plan and after it ends. Upgrades start now and charge only
 * for the days left; a cheaper choice starts at the next renewal.
 */
export function PlanBuilder({ onChanged }: { onChanged: () => void }) {
  const toast = useToast();
  const summary = useApi<any>("/billing/summary");
  const s = summary.data;
  const [plan, setPlan] = useState<Sellable>("negosyo");
  const [period, setPeriod] = useState<Period>("monthly");
  const [addons, setAddons] = useState<Partial<Record<AddonCode, number>>>({});
  const [q, setQ] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Start from what the business has now, or from the cheapest plan that fits what it uses.
  useEffect(() => {
    if (!s) return;
    const from = s.current && !s.current.legacy && s.current.plan !== "trial" ? s.current : s.suggested;
    if (from?.plan && from.plan !== "trial") {
      setPlan(from.plan);
      setPeriod(from.period === "yearly" ? "yearly" : "monthly");
      setAddons(from.addons ?? {});
    }
  }, [s?.current?.plan]); // eslint-disable-line react-hooks/exhaustive-deps

  const allowedAddons = useMemo(() => ADDONS.filter((a) => a.plans.includes(plan)), [plan]);
  useEffect(() => {
    const clean = Object.fromEntries(Object.entries(addons).filter(([k, n]) => n && allowedAddons.some((a) => a.code === k)));
    let stop = false;
    api<any>("/billing/quote", { body: { plan, period, addons: clean } }).then((r) => !stop && (setQ(r), setError(null))).catch((e) => !stop && setError((e as Error).message));
    return () => { stop = true; };
  }, [plan, period, addons, allowedAddons]);

  const change = async () => {
    setBusy(true);
    setError(null);
    try {
      const clean = Object.fromEntries(Object.entries(addons).filter(([k, n]) => n && allowedAddons.some((a) => a.code === k)));
      const r = await api<any>("/billing/change", { body: { plan, period, addons: clean } });
      if (r.url) window.location.href = r.url;
      else if (r.scheduled) { toast(`Saved. The new plan starts ${String(r.startsAt).slice(0, 10)}, when your paid period ends.`); summary.reload(); onChanged(); }
      else { toast("Plan changed."); summary.reload(); onChanged(); }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (!s) return <Skeleton className="h-96 rounded-2xl" />;
  const cur = s.current;
  const same = cur && cur.plan === plan && cur.period === period && JSON.stringify(cur.addons ?? {}) === JSON.stringify(Object.fromEntries(Object.entries(addons).filter(([, n]) => n)));
  const step = (code: AddonCode, d: number) => setAddons({ ...addons, [code]: Math.max(0, Math.min(code === "payroll" ? 1 : 200, (addons[code] ?? 0) + d)) });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-600">Using now: <b className="tabular-nums text-slate-900">{s.usage.users}</b> users, <b className="tabular-nums text-slate-900">{s.usage.devices}</b> devices, <b className="tabular-nums text-slate-900">{s.usage.branches}</b> branch{s.usage.branches === 1 ? "" : "es"}.</p>
        <div className="grid grid-cols-2 gap-1 rounded-xl bg-page p-1 text-sm" role="radiogroup" aria-label="Billing period">
          {(["monthly", "yearly"] as Period[]).map((p) => <button key={p} role="radio" aria-checked={period === p} onClick={() => setPeriod(p)} className={`min-h-10 rounded-lg px-4 font-semibold ${period === p ? "bg-white text-navy shadow-sm" : "text-slate-600"}`}>{p === "monthly" ? "Monthly" : "Yearly, 2 months free"}</button>)}
        </div>
      </div>

      <div className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-2 md:mx-0 md:grid md:grid-cols-5 md:overflow-visible md:px-0">
        {PLANS.map((p) => {
          const active = plan === p.code;
          const isCur = cur?.plan === p.code;
          const price = period === "yearly" ? p.monthly * 10 : p.monthly;
          return (
            <button key={p.code} type="button" onClick={() => setPlan(p.code as Sellable)} aria-pressed={active} className={`flex w-[72%] shrink-0 snap-start flex-col rounded-2xl border bg-white p-4 text-left transition sm:w-[44%] md:w-auto ${active ? "border-navy ring-2 ring-navy" : "border-line hover:border-navy/50"}`}>
              <div className="flex items-center justify-between gap-2"><span className="text-lg font-bold text-navy">{p.name}</span>{isCur && <Badge tone="good">Current</Badge>}{!isCur && p.code === "negosyo" && <Badge tone="warn">Popular</Badge>}</div>
              <span className="text-xs text-slate-500">{p.forWho}</span>
              <span className="mt-3 text-2xl font-bold tracking-tight text-navy tabular-nums">{price ? peso(price) : "₱0"}<span className="text-sm font-medium text-slate-500">{price ? (period === "yearly" ? "/year" : "/month") : " forever"}</span></span>
              <span className="mt-2 text-xs text-slate-600">{p.branches} branch{p.branches === 1 ? "" : "es"}, {p.devices} device{p.devices === 1 ? "" : "s"}, {p.users === null ? "unlimited" : p.users} user{p.users === 1 ? "" : "s"}</span>
              <ul className="mt-3 space-y-1 text-xs text-slate-700">{HIGHLIGHTS[p.code as Sellable].map((h) => <li key={h} className="flex gap-1.5"><span className="text-accent">✓</span>{h}</li>)}</ul>
            </button>
          );
        })}
      </div>

      {allowedAddons.length > 0 && (
        <div className="rounded-2xl border border-line bg-white p-4">
          <p className="mb-3 font-semibold text-navy">Add-ons</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {allowedAddons.map((a) => (
              <div key={a.code} className="flex items-center justify-between gap-3 rounded-xl bg-page p-3">
                <div><p className="text-sm font-semibold">{a.label}</p><p className="text-xs text-slate-500">{peso(period === "yearly" ? a.monthly * 10 : a.monthly)} {period === "yearly" ? "a year" : "a month"} each</p></div>
                <div className="flex items-center gap-1">
                  <button type="button" aria-label={`Fewer: ${a.label}`} className="grid size-10 place-items-center rounded-lg bg-white text-lg ring-1 ring-line" onClick={() => step(a.code, -1)}>−</button>
                  <span className="w-8 text-center font-bold tabular-nums">{addons[a.code] ?? 0}</span>
                  <button type="button" aria-label={`More: ${a.label}`} className="grid size-10 place-items-center rounded-lg bg-white text-lg ring-1 ring-line" onClick={() => step(a.code, 1)}>+</button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="rounded-2xl border border-navy bg-white p-4 shadow-lg">
        {!q ? <Skeleton className="h-16" /> : (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="text-sm text-slate-600">{q.quote.lines.map((l: any) => `${l.qty > 1 ? `${l.qty} × ` : ""}${l.label} ${peso(l.amount)}`).join(" + ")}</p>
              <p className="text-2xl font-bold tracking-tight text-navy tabular-nums">{peso(q.quote.total)}<span className="text-sm font-medium text-slate-500">{period === "yearly" ? "/year" : "/month"}</span></p>
              <p className="text-xs text-slate-600">
                {q.quote.limits.users === null ? "Unlimited" : q.quote.limits.users} users, {q.quote.limits.devices} devices, {q.quote.limits.branches} branch{q.quote.limits.branches === 1 ? "" : "es"}.{" "}
                {q.starts === "renewal" ? `Starts ${String(q.current?.expires_at).slice(0, 10)}, when your paid period ends. Nothing to pay now.` : q.dueNow !== q.quote.total ? `Pay ${peso(q.dueNow)} now for the days left; your renewal date stays the same.` : q.dueNow ? `Pay ${peso(q.dueNow)} now.` : "Free, starts now."}
              </p>
              {q.short.length > 0 && <p className="mt-1 text-xs font-semibold text-red-700">Too small for what you use now: {q.short.join("; ")}.</p>}
              {q.cheaper && <p className="mt-1 text-xs font-semibold text-green-700">Save {peso(q.quote.total - q.cheaper.total)}: {PLANS.find((p) => p.code === q.cheaper.plan)?.name}{Object.keys(q.cheaper.addons).length ? " with add-ons" : ""} covers what you use for {peso(q.cheaper.total)}. <button className="underline" onClick={() => { setPlan(q.cheaper.plan); setAddons(q.cheaper.addons); }}>Use it</button></p>}
            </div>
            <Button className="min-h-12 shrink-0" disabled={busy || !!same || q.short.length > 0} onClick={change}>{busy ? "Working…" : same ? "Your current plan" : q.starts === "renewal" ? "Switch at renewal" : q.dueNow ? "Pay with HitPay" : "Switch now"}</Button>
          </div>
        )}
        <ErrorText>{error}</ErrorText>
      </div>
      {s.pending && <p className="rounded-2xl bg-page p-3 text-sm">Coming next: <b>{PLANS.find((p) => p.code === s.pending.plan)?.name}</b> from {String(s.pending.startsAt).slice(0, 10)}.</p>}
      {plan !== "pro" && <p className="text-xs text-slate-500">Not in {PLANS.find((p) => p.code === plan)?.name}: {[...TOOL_MODULES.map((t) => t.id), ...MODULES.map((m) => m.id)].filter((id) => !PLANS.find((p) => p.code === plan)!.modules.includes(id) && !(addons.payroll && (id === "payroll" || id === "staff_hr"))).map((id) => NAMES[id]).slice(0, 8).join(", ")}{"…"} Need more than Pro? Ask for a <a className="underline" href="mailto:hello@asensopro.com?subject=Custom%20plan">Custom plan</a>.</p>}
    </div>
  );
}

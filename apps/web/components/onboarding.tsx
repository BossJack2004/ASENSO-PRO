/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import { categoryProfile } from "@precodes/core";
import Link from "next/link";
import { useState } from "react";
import { api, useApi } from "@/lib/api";
import { useMe } from "@/components/me";
import { Card } from "@/components/ui";

interface Onboarding {
  plan: string;
  trial: boolean;
  status: string;
  expiresAt: string;
  daysLeft: number;
  locked: boolean;
  counts: Record<string, number>;
  maxTerminals?: number;
  checklistDismissed?: boolean;
}

export function useOnboarding() {
  const { isProvider } = useMe();
  return useApi<Onboarding>(isProvider ? null : "/onboarding");
}

/** Shown on every business page during the trial and after the license lapses. */
export function TrialBanner() {
  const { data } = useOnboarding();
  const { can } = useMe();
  if (!data || (!data.trial && !data.locked)) return null;
  const owner = can("subscriptions.manage");
  if (data.locked) {
    return (
      <div className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-900">
        <b>Your {data.trial ? "free trial" : "subscription"} has ended.</b> Reports and records stay available, but selling is paused.{" "}
        {owner ? <Link href="/subscription" className="font-medium underline">Enter a license key</Link> : "Ask the owner to enter a license key."}
      </div>
    );
  }
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
      <span>
        <b>Free trial:</b> {data.daysLeft} day{data.daysLeft === 1 ? "" : "s"} left. Every feature is on during the trial.
      </span>
      {owner && <Link href="/subscription" className="font-medium underline">Enter license key</Link>}
    </div>
  );
}

type StepItem = { key: string; label: string; href: string; done: (c: Record<string, number>) => boolean; why?: string; cta?: string };

function checklistItems(industry?: string | null, businessType?: string | null, modules: string[] = []): StepItem[] {
  const p = categoryProfile(industry, businessType);
  const has = (m: string) => modules.includes(m);
  if (p.archetype === "freelance") {
    const items: StepItem[] = [
      { key: "services", label: "Add your services, packages & rates", href: "/products", done: (c) => c.products > 0 },
    ];
    if (has("quotations")) items.push({ key: "quote", label: "Draft your first client proposal or quote", href: "/quotations", done: (c) => c.quotes > 0 });
    else if (has("appointments")) items.push({ key: "appt", label: `Schedule your first ${p.nav.appointments.toLowerCase().replace(/s$/, "")}`, href: "/appointments", done: (c) => c.appointments > 0 });
    items.push(
      { key: "tax", label: "Check your BIR 8% vs graduated tax & Form 2307 setup", href: "/tax", done: (c) => c.tin > 0 },
      { key: "brand", label: "Add your logo, TIN & invoice header", href: "/settings", done: (c) => c.receipt > 0 && c.tin > 0 },
      { key: "invoice", label: "Issue your first client invoice", href: "/pos", done: (c) => c.sales > 0 },
    );
    return items;
  }

  const first: StepItem = { key: "products", label: `Add your ${p.nav.products.toLowerCase()}`, why: "What you sell and the price. The sample items are already there if you chose them; edit or delete them.", cta: "Open products", href: "/products", done: (c) => c.products > 0 };
  const middle: StepItem[] = [];
  if (p.archetype === "market" && has("daily_prices")) middle.push({ key: "prices", label: "Set today's market prices", href: "/prices", done: (c) => c.prices > 0 });
  else if (p.archetype === "market" && (has("batches") || has("expiry"))) middle.push({ key: "batches", label: "Receive sacks & goods with expiry dates", href: "/batches", done: (c) => c.batches > 0 });
  else if ((industry === "construction_supply" || industry === "catering") && has("quotations")) middle.push({ key: "quotes", label: `Create your first ${p.nav.quotations.toLowerCase().replace(/s$/, "")}`, href: "/quotations", done: (c) => c.quotes > 0 });
  else if ((industry === "laundry" || industry === "repair_shop") && has("job_orders")) middle.push({ key: "jobs", label: `Create a sample ${p.terms.jobNewLabel.replace(/^New /i, "")}`, href: "/job-orders", done: (c) => c.jobs > 0 });
  else if (industry === "gym" && has("memberships")) middle.push({ key: "plans", label: "Set up your monthly & session pass plans", href: "/members", done: (c) => c.plans > 0 });
  else if ((industry === "water_refilling" || industry === "lpg_dealer") && has("container_deposits")) middle.push({ key: "deposits", label: `Set up ${p.nav.deposits.toLowerCase()}`, href: "/deposits", done: (c) => c.deposits > 0 });
  else if (has("tables")) middle.push({ key: "tables", label: "Set up your floor & tables", href: "/tables", done: (c) => c.tables > 0 });
  else if (p.archetype === "food" && (has("kitchen_tickets") || has("order_queue"))) middle.push({ key: "kitchen", label: `Open the ${p.nav.kitchen.toLowerCase()}`, href: "/kitchen", done: (c) => c.kitchen > 0 });
  else if (p.archetype === "food" && (has("batches") || has("expiry"))) middle.push({ key: "batches", label: "Record bake batches & shelf-life dates", href: "/batches", done: (c) => c.batches > 0 });
  else if ((industry === "clinic" || p.archetype === "service") && has("appointments")) middle.push({ key: "appt", label: `Schedule your first ${p.nav.appointments.toLowerCase().replace(/s$/, "")}`, href: "/appointments", done: (c) => c.appointments > 0 });
  else if (p.archetype === "health" && (has("batches") || has("expiry"))) middle.push({ key: "batches", label: "Receive stock with lot numbers & expiry dates", href: "/batches", done: (c) => c.batches > 0 });
  else if (p.archetype === "stay" && has("rooms")) middle.push({ key: "rooms", label: `Add your ${p.nav.rooms.toLowerCase()} & nightly rates`, href: "/rooms", done: (c) => c.rooms > 0 });

  return [
    first,
    { key: "pin", label: "Set your own PIN", why: "You sign in on your tablets and computers with a 6-digit PIN instead of your password.", cta: "Set my PIN", href: "/account", done: (c) => c.pins > 0 },
    { key: "staff", label: "Add your staff and their PINs", why: "Just a name, a PIN and what they do. No email needed. Skip this if you work alone.", cta: "Add staff", href: "/staff", done: (c) => c.users > 1 },
    { key: "device", label: "Connect your tablet or computer", why: "Install the app, open it, then sign in once or scan its QR code. Each device uses one slot of your plan; staff do not.", cta: "Connect a device", href: "/connect", done: (c) => c.devices > 0 },
    ...middle,
    { key: "sale", label: `Make your first ${p.terms.saleSingular.toLowerCase()}`, why: "On the device: type your PIN, tap an item, then Charge. It shows here within seconds.", cta: "Open web POS", href: "/pos", done: (c) => c.sales > 0 },
    { key: "look", label: "Add your address, TIN and receipt message", why: "Printed on every receipt. You can sell before this is done.", cta: "Open settings", href: "/settings", done: (c) => c.receipt > 0 && c.tin > 0 },
  ];
}

/** First-run checklist, tailored to the specific industry chosen at sign-up. */
export function SetupChecklist({ industry, businessType }: { industry?: string | null; businessType?: string | null }) {
  const { data, reload } = useOnboarding();
  const { modules } = useMe();
  const [hiding, setHiding] = useState(false);
  if (!data || data.checklistDismissed) return null;
  const isFreelance = Boolean(industry && industry.startsWith("freelance_"));
  const items = checklistItems(industry, businessType, modules);
  const done = items.filter((i) => i.done(data.counts)).length;
  if (done === items.length) return null;
  const hide = async () => {
    setHiding(true);
    try {
      await api("/businesses/me", { method: "PATCH", body: { onboarding_step: 99 } });
      await reload();
    } catch {
      // Only owners with Settings can hide it; others simply keep seeing the list.
    } finally {
      setHiding(false);
    }
  };
  const next = items.find((i) => !i.done(data.counts));
  return (
    <section className="overflow-hidden rounded-3xl border border-stone-200 bg-white">
      <header className="flex flex-wrap items-center justify-between gap-3 bg-navy px-5 py-4 text-white">
        <div>
          <h2 className="text-lg font-bold">Set up your {isFreelance ? "workspace" : "business"}</h2>
          <p className="text-sm text-white/70">{done} of {items.length} done. Each step ticks itself.</p>
        </div>
        <button type="button" onClick={hide} disabled={hiding} className="text-sm text-white/70 underline hover:text-white">{hiding ? "Hiding…" : "Hide"}</button>
      </header>
      <div className="h-1.5 bg-stone-100"><div className="h-1.5 bg-accent transition-all" style={{ width: `${(done / items.length) * 100}%` }} /></div>
      <ol className="divide-y divide-stone-100">
        {items.map((i, n) => {
          const ok = i.done(data.counts);
          const current = i === next;
          return (
            <li key={i.key} className={`flex items-start gap-4 px-5 py-4 ${current ? "bg-emerald-50/60" : ""}`}>
              <span className={`grid size-8 shrink-0 place-items-center rounded-full text-sm font-bold ${ok ? "bg-emerald-600 text-white" : current ? "bg-accent text-white" : "bg-stone-100 text-stone-500"}`} aria-hidden>{ok ? "✓" : n + 1}</span>
              <div className="min-w-0 flex-1">
                <p className={`font-semibold ${ok ? "text-stone-400 line-through" : "text-navy"}`}>
                  {i.label}
                  {i.key === "device" && data.maxTerminals ? <span className="ml-2 rounded-full bg-stone-100 px-2 py-0.5 text-xs font-semibold text-stone-600 no-underline">{data.counts.devices} of {data.maxTerminals} devices used</span> : null}
                </p>
                {!ok && i.why && <p className="mt-0.5 text-sm text-stone-600">{i.why}</p>}
              </div>
              {!ok && <Link href={i.href} className={`inline-flex min-h-10 shrink-0 items-center rounded-xl px-4 text-sm font-semibold ${current ? "bg-navy text-white" : "border border-stone-300 bg-white text-navy"}`}>{i.cta ?? "Start"}</Link>}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

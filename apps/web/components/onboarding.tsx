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

type StepItem = { key: string; label: string; href: string; done: (c: Record<string, number>) => boolean };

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

  const first: StepItem = { key: "products", label: `Add your ${p.nav.products.toLowerCase()}`, href: "/products", done: (c) => c.products > 0 };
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
    ...middle,
    { key: "staff", label: "Add a cashier or staff login", href: "/staff", done: (c) => c.users > 1 },
    { key: "look", label: "Set your receipt header, TIN & login link", href: "/settings", done: (c) => c.receipt > 0 && c.tin > 0 },
    { key: "device", label: "Connect your tablet or computer (scan its QR code)", href: "/connect", done: (c) => c.devices > 0 },
    { key: "sale", label: `Record your first ${p.terms.saleSingular.toLowerCase()}`, href: "/pos", done: (c) => c.sales > 0 },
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
  return (
    <Card title={`Set up your ${isFreelance ? "freelance workspace" : "business"} (${done} of ${items.length} done)`}>
      <p className="mb-2 text-xs text-stone-500">
        Each step ticks itself when it is done.{" "}
        <button type="button" onClick={hide} disabled={hiding} className="underline">{hiding ? "Hiding…" : "Hide this list"}</button>
      </p>
      <div className="mb-3 h-2 rounded-full bg-stone-100">
        <div className="h-2 rounded-full bg-emerald-700" style={{ width: `${(done / items.length) * 100}%` }} />
      </div>
      <ul className="divide-y divide-stone-100">
        {items.map((i) => {
          const ok = i.done(data.counts);
          return (
            <li key={i.key} className="flex items-center justify-between py-2 text-sm">
              <span className={ok ? "text-stone-400 line-through" : ""}>{ok ? "✓ " : "○ "}{i.label}</span>
              {!ok && <Link href={i.href} className="text-emerald-800 underline">Start</Link>}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import Link from "next/link";
import { useApi } from "@/lib/api";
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

const COMMON = [
  { key: "products", label: "Add your products or services", href: "/products", done: (c: Record<string, number>) => c.products > 0 },
  { key: "staff", label: "Add a cashier or staff login", href: "/staff", done: (c: Record<string, number>) => c.users > 1 },
  { key: "look", label: "Add your logo and share your staff login link", href: "/settings", done: () => false },
  { key: "device", label: "Connect your tablet or open the web POS", href: "/downloads", done: (c: Record<string, number>) => c.devices > 0 },
];
const BY_TYPE: Record<string, { key: string; label: string; href: string; done: (c: Record<string, number>) => boolean }[]> = {
  restaurant: [{ key: "tables", label: "Draw your tables", href: "/tables", done: (c) => c.tables > 0 }],
  cafe: [{ key: "kitchen", label: "Open the kitchen and pickup screen", href: "/kitchen", done: () => false }],
  fast_food: [{ key: "kitchen", label: "Open the kitchen and pickup screen", href: "/kitchen", done: () => false }],
  salon: [{ key: "appt", label: "Book your first appointment", href: "/appointments", done: () => false }],
  pharmacy: [{ key: "batches", label: "Receive stock with batch and expiry", href: "/batches", done: () => false }],
  hotel: [{ key: "rooms", label: "Add your rooms and rates", href: "/rooms", done: (c) => c.rooms > 0 }],
};

/** First-run checklist, tailored to the business type chosen at sign-up. */
export function SetupChecklist({ businessType }: { businessType?: string }) {
  const { data } = useOnboarding();
  if (!data) return null;
  const items = [...COMMON.slice(0, 1), ...(BY_TYPE[businessType ?? ""] ?? []), ...COMMON.slice(1), { key: "sale", label: "Ring up your first sale", href: "/pos", done: (c: Record<string, number>) => c.sales > 0 }];
  const done = items.filter((i) => i.done(data.counts)).length;
  if (done === items.length) return null;
  return (
    <Card title={`Set up your business (${done} of ${items.length} done)`}>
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

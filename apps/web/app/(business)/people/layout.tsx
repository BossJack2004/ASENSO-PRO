/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { useMe } from "@/components/me";

const TABS = [
  { href: "/people", label: "Team" },
  { href: "/people/schedule", label: "Schedules" },
  { href: "/people/attendance", label: "Attendance & DTR" },
  { href: "/people/leave", label: "Leave & holidays" },
  { href: "/people/payroll", label: "Payroll", perm: "payroll.manage" },
];

/** Sub-navigation shared by the People pages. */
export default function PeopleLayout({ children }: { children: ReactNode }) {
  const path = usePathname();
  const { can } = useMe();
  if (!can("people.manage")) return <p className="rounded-xl bg-amber-50 p-4 text-amber-900">Ask the owner for the Manage staff access card to open this page.</p>;
  const active = TABS.filter((t) => path === t.href || path.startsWith(t.href + "/")).sort((a, b) => b.href.length - a.href.length)[0]?.href;
  return (
    <div className="space-y-5">
      <nav className="-mx-4 flex gap-1 overflow-x-auto px-4 pb-1 md:mx-0 md:px-0" aria-label="People">
        {TABS.filter((t) => !t.perm || can(t.perm)).map((t) => (
          <Link key={t.href} href={t.href} aria-current={active === t.href ? "page" : undefined} className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold ${active === t.href ? "bg-navy text-white" : "bg-white text-stone-700 ring-1 ring-stone-200 hover:ring-stone-400"}`}>
            {t.label}
          </Link>
        ))}
      </nav>
      {children}
    </div>
  );
}

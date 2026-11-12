/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import { use } from "react";
import { useApi } from "@/lib/api";
import { Slip } from "@/components/slip";

/** Membership pass: print it, or share the link so the member shows the QR on their phone. */
export default function Pass({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data: m } = useApi<any>(`/memberships/${id}`);
  if (!m) return <p className="p-6 text-sm">Loading pass…</p>;
  return (
    <Slip ready business={m.business} title="Member pass" number={m.number} code={m.code}
      rows={[["Member", m.member_name], ["Plan", m.plan_name], ["Valid", m.starts_on ? `${m.starts_on} to ${m.ends_on}` : "After payment"], ...(m.visits_left !== null ? [["Visits left", String(m.visits_left)] as [string, string]] : [])]}
      link={`${window.location.origin}/t/${m.code}`}
      note="Show this QR at the front desk to check in. The pass is for the member named above only." />
  );
}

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
import { manilaTime, peso } from "@/lib/format";
import { Slip } from "@/components/slip";

/** Deposit slip the customer keeps; scanning it at return matches the gallons or tanks. */
export default function DepositSlip({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data: d } = useApi<any>(`/container-deposits/${id}`);
  if (!d) return <p className="p-6 text-sm">Loading slip…</p>;
  return (
    <Slip ready business={d.business} title="Deposit slip" number={d.number} code={d.code}
      rows={[["Customer", d.customer_name], ...(d.contact_number ? [["Mobile", d.contact_number] as [string, string]] : []), ["Date", manilaTime(d.created_at)], [`${d.type_name} × ${d.quantity}`, peso(d.paid)], ["Deposit each", peso(d.per_container)], ["Paid by", String(d.method).replace(/_/g, " ")], ...(d.returned ? [["Returned so far", `${d.returned} (${peso(d.refunded)})`] as [string, string]] : [])]}
      note="Refundable when the containers are returned in good condition. Keep this slip. This is not an official receipt." />
  );
}

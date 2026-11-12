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
import { peso } from "@/lib/format";
import { Slip } from "@/components/slip";

/** Booking confirmation with the deposit received; the QR opens the booking at the POS. */
export default function BookingSlip({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data: b } = useApi<any>(`/event-bookings/${id}`);
  if (!b) return <p className="p-6 text-sm">Loading…</p>;
  return (
    <Slip ready business={b.business} title="Booking" number={b.number} code={b.code}
      rows={[["Event", b.title], ["Date", `${b.event_date}${b.event_time ? ` ${b.event_time}` : ""}`], ...(b.venue ? [["Venue", b.venue] as [string, string]] : []), ...(b.pax ? [["Guests", String(b.pax)] as [string, string]] : []), ["Customer", b.customer_name], ["Total", peso(b.total)], ["Deposit received", peso(b.deposit_paid)], ["Balance", peso(b.balance)]]}
      link={b.link}
      note="Deposit receipt for your booking. The official receipt is issued when the balance is paid." />
  );
}

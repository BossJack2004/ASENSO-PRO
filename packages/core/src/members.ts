/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

/**
 * Memberships (gym, dance studio, spa packages) and container deposits
 * (water gallons, LPG tanks).
 *
 * Dates are Manila calendar dates (YYYY-MM-DD). A membership bought today for
 * 30 days runs today through day 30 inclusive. Renewing early adds the days
 * after the current end date, so nobody loses paid days.
 */

const DAY = 86_400_000;
const toDate = (d: string) => Date.parse(`${d}T00:00:00Z`);
const fromDate = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export function manilaDay(at: Date = new Date()): string {
  return fromDate(at.getTime() + 8 * 3_600_000);
}

/** Start and end dates for a purchase or renewal. */
export function membershipPeriod(days: number, today: string, currentEnd?: string | null): { startsOn: string; endsOn: string } {
  const startsOn = currentEnd && currentEnd >= today ? fromDate(toDate(currentEnd) + DAY) : today;
  return { startsOn, endsOn: fromDate(toDate(startsOn) + (days - 1) * DAY) };
}

export type MembershipState = "pending_payment" | "active" | "not_started" | "expired" | "used_up" | "cancelled";

export interface MembershipLike {
  status: string; // pending_payment | active | cancelled
  starts_on: string | null;
  ends_on: string | null;
  visits_left: number | null;
}

/** What the front desk should see when a pass is scanned. */
export function membershipState(m: MembershipLike, today: string): { state: MembershipState; daysLeft: number; canCheckIn: boolean; label: string } {
  if (m.status === "cancelled") return { state: "cancelled", daysLeft: 0, canCheckIn: false, label: "Cancelled" };
  if (m.status === "pending_payment" || !m.starts_on || !m.ends_on) return { state: "pending_payment", daysLeft: 0, canCheckIn: false, label: "Not paid yet" };
  if (today < m.starts_on) return { state: "not_started", daysLeft: 0, canCheckIn: false, label: `Starts ${m.starts_on}` };
  const daysLeft = Math.round((toDate(m.ends_on) - toDate(today)) / DAY) + 1;
  if (daysLeft <= 0) return { state: "expired", daysLeft: 0, canCheckIn: false, label: `Expired ${m.ends_on}` };
  if (m.visits_left !== null && m.visits_left <= 0) return { state: "used_up", daysLeft, canCheckIn: false, label: "No visits left" };
  return { state: "active", daysLeft, canCheckIn: true, label: daysLeft === 1 ? "Last day today" : `Active, ${daysLeft} days left` };
}

/** Deposit refund for returned containers; a damaged one can be refunded less. */
export function containerRefund(perContainer: number, returned: number, deduction = 0): number {
  return Math.max(0, perContainer * returned - deduction);
}

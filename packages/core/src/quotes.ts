/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

/**
 * Quotations (hardware, catering, printing, repairs) and bookings (catering
 * events, resort cottages and function halls).
 *
 * A quotation lists products at quoted prices, with an optional discount and
 * a valid-until date. It can be accepted by the customer online, then turned
 * into a sale, a job order or a booking. A booking holds a date, a deposit
 * and lines; the balance is paid at the POS with the deposit counted.
 */
import type { JobLine } from "./jobs.js";

export const QUOTE_STATUSES = ["draft", "sent", "accepted", "declined", "converted", "cancelled"] as const;
export type QuoteStatus = (typeof QUOTE_STATUSES)[number];

export const QUOTE_STATUS_LABEL: Record<QuoteStatus | "expired", string> = {
  draft: "Draft",
  sent: "Sent",
  accepted: "Accepted",
  declined: "Declined",
  converted: "Done",
  cancelled: "Cancelled",
  expired: "Expired",
};

export interface QuoteTotals {
  subtotal: number;
  discount: number;
  total: number;
}

/** Lines total less a discount in centavos, never below zero. */
export function quoteTotals(lines: JobLine[], discount = 0): QuoteTotals {
  const subtotal = lines.reduce((s, l) => s + Math.round(l.unitPrice * l.quantity), 0);
  const d = Math.min(Math.max(0, discount), subtotal);
  return { subtotal, discount: d, total: subtotal - d };
}

/** A sent quotation past its date shows as expired; the others keep their status. */
export function quoteStatus(status: QuoteStatus, validUntil: string | null, today: string): QuoteStatus | "expired" {
  if ((status === "sent" || status === "draft") && validUntil && validUntil < today) return "expired";
  return status;
}

export const BOOKING_STATUSES = ["reserved", "confirmed", "completed", "cancelled"] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

/**
 * Job orders: laundry loads, repairs, printing, tailoring, alterations.
 * The customer leaves something, gets a claim stub with a QR, and comes back
 * when it is ready. Paying at claim time is a normal sale, with any deposit
 * taken at drop-off counted as already paid.
 */

export const JOB_STATUSES = ["received", "in_progress", "ready", "claimed", "cancelled"] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];

export const JOB_STATUS_LABEL: Record<JobStatus, string> = {
  received: "Received",
  in_progress: "Being worked on",
  ready: "Ready for pick-up",
  claimed: "Claimed",
  cancelled: "Cancelled",
};

const NEXT: Record<JobStatus, JobStatus[]> = {
  received: ["in_progress", "ready", "cancelled"],
  in_progress: ["ready", "received", "cancelled"],
  ready: ["claimed", "in_progress", "cancelled"],
  claimed: [],
  cancelled: [],
};

export function canMoveJob(from: JobStatus, to: JobStatus): boolean {
  return NEXT[from].includes(to);
}

export interface JobLine {
  productId?: string;
  name: string;
  quantity: number;
  unitPrice: number; // centavos
}

export function jobTotal(lines: JobLine[]): number {
  return lines.reduce((s, l) => s + Math.round(l.unitPrice * l.quantity), 0);
}

/** What is left to pay at pick-up after the deposit. Never below zero. */
export function jobBalance(total: number, depositPaid: number): number {
  return Math.max(0, total - depositPaid);
}

/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

export const ORDER_CHANNELS = [
  "dine_in",
  "takeout",
  "delivery",
  "pickup",
  "grabfood",
  "foodpanda",
  "precodes_online",
  "other",
] as const;
export type OrderChannel = (typeof ORDER_CHANNELS)[number];

export const EXTERNAL_ORDER_STATUSES = [
  "new",
  "pending_acceptance",
  "accepted",
  "preparing",
  "ready_for_pickup",
  "dispatched",
  "completed",
  "cancelled",
  "rejected",
  "failed",
] as const;
export type ExternalOrderStatus = (typeof EXTERNAL_ORDER_STATUSES)[number];

const TERMINAL: ReadonlySet<ExternalOrderStatus> = new Set(["completed", "cancelled", "rejected", "failed"]);

/** Order of normal progress. Used to ignore stale, out-of-order webhook events. */
const RANK: Record<ExternalOrderStatus, number> = {
  new: 0,
  pending_acceptance: 1,
  accepted: 2,
  preparing: 3,
  ready_for_pickup: 4,
  dispatched: 5,
  completed: 6,
  cancelled: 6,
  rejected: 6,
  failed: 6,
};

/**
 * Decide whether an incoming status should replace the current one.
 * Terminal states are final. Earlier statuses arriving late are ignored.
 */
export function shouldApplyStatus(current: ExternalOrderStatus, incoming: ExternalOrderStatus): boolean {
  if (current === incoming) return false;
  if (TERMINAL.has(current)) return false;
  if (TERMINAL.has(incoming)) return true;
  return RANK[incoming] > RANK[current];
}

/** When stock is deducted for an external order. Configured per integration. */
export type DeductionStage = "on_accept" | "on_complete";

export function stockActionFor(
  stage: DeductionStage,
  from: ExternalOrderStatus,
  to: ExternalOrderStatus,
  alreadyDeducted: boolean,
): "deduct" | "restore" | "none" {
  if (!alreadyDeducted) {
    if (stage === "on_accept" && to === "accepted") return "deduct";
    if (stage === "on_complete" && to === "completed") return "deduct";
    // Orders can skip straight to completed if events were missed.
    if (to === "completed") return "deduct";
    return "none";
  }
  if (to === "cancelled" || to === "rejected" || to === "failed") return "restore";
  return "none";
}

/** Document numbering: one sequence per terminal per document type, never reused. */
export function formatDocNumber(prefix: string, terminalCode: string, seq: number): string {
  if (!Number.isInteger(seq) || seq < 1) throw new Error("sequence must start at 1");
  return `${prefix}-${terminalCode}-${String(seq).padStart(8, "0")}`;
}

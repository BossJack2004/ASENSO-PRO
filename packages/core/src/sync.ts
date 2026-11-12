/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

/**
 * Offline sync rules shared by the POS apps and the API.
 *
 * Ownership model:
 * - Device-owned, append-only: sales, sale items, payments, refunds, voids,
 *   shifts, cash movements, inventory ledger rows, expenses created on device.
 *   The device creates them with a UUID and an idempotency key. The server
 *   accepts each one once and never overwrites it.
 * - Cloud-owned, versioned: products, categories, prices, customers, settings,
 *   users, roles. The server holds the current version. Devices pull changes
 *   and submit edits with the version they started from.
 */

export type SyncStatus = "synced" | "pending" | "syncing" | "failed" | "requires_attention";

export type EntityKind =
  | "category"
  | "sale"
  | "refund"
  | "void"
  | "shift"
  | "cash_movement"
  | "inventory_movement"
  | "expense"
  | "customer"
  | "product"
  | "product_options"
  | "table"
  | "kitchen_ticket"
  | "kitchen_ticket_status"
  | "stay_checkout"
  | "appointment_status"
  | "job_order_claim"
  | "membership_activate"
  | "membership_checkin"
  | "record_closed"
  | "attendance_punch";

export const APPEND_ONLY: ReadonlySet<EntityKind> = new Set([
  "kitchen_ticket",
  "sale",
  "refund",
  "void",
  "shift",
  "cash_movement",
  "inventory_movement",
  "expense",
]);

export interface SyncOperation {
  /** Unique per operation. Re-sending the same key is safe. */
  idempotencyKey: string;
  entity: EntityKind;
  entityId: string;
  /** Version the device based its edit on. Only for versioned entities. */
  baseVersion?: number;
  payload: unknown;
  createdAt: string;
  attempts: number;
  status: SyncStatus;
  lastError?: string;
  nextAttemptAt?: string;
}

export type ServerDecision =
  | { result: "applied"; version?: number }
  | { result: "duplicate" }
  | { result: "conflict"; serverVersion: number; resolution: "server_wins_recorded" }
  | { result: "rejected"; error: string; retryable: boolean };

/**
 * Deterministic conflict rule for versioned entities: the server copy wins and
 * the device's attempted change is stored in sync_logs for a person to review.
 * Append-only entities never conflict; they are either new or duplicates.
 */
export function decide(
  op: Pick<SyncOperation, "entity" | "baseVersion">,
  state: { alreadyApplied: boolean; serverVersion?: number },
): ServerDecision {
  if (state.alreadyApplied) return { result: "duplicate" };
  if (APPEND_ONLY.has(op.entity)) return { result: "applied" };
  if (state.serverVersion === undefined) return { result: "applied", version: 1 };
  if (op.baseVersion === state.serverVersion) return { result: "applied", version: state.serverVersion + 1 };
  return { result: "conflict", serverVersion: state.serverVersion, resolution: "server_wins_recorded" };
}

/** Exponential backoff with full jitter, capped at 30 minutes. */
export function nextRetryDelayMs(attempts: number, random: () => number = Math.random): number {
  const base = 5_000;
  const cap = 30 * 60_000;
  const ceiling = Math.min(cap, base * 2 ** Math.max(0, attempts));
  return Math.round(ceiling * (0.5 + random() * 0.5));
}

/** After this many failed attempts an operation moves to requires_attention. */
export const MAX_AUTOMATIC_ATTEMPTS = 12;

export function afterFailure(op: SyncOperation, error: string, retryable: boolean, now: Date): SyncOperation {
  const attempts = op.attempts + 1;
  if (!retryable || attempts >= MAX_AUTOMATIC_ATTEMPTS) {
    return { ...op, attempts, status: "requires_attention", lastError: error, nextAttemptAt: undefined };
  }
  return {
    ...op,
    attempts,
    status: "failed",
    lastError: error,
    nextAttemptAt: new Date(now.getTime() + nextRetryDelayMs(attempts)).toISOString(),
  };
}

/** A device may delete its local pending copy only after these server results. */
export function safeToClearLocal(d: ServerDecision): boolean {
  return d.result === "applied" || d.result === "duplicate" || d.result === "conflict";
}

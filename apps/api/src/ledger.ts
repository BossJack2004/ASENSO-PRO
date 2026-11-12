/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

import { validateMovement, type Movement } from "@precodes/core";
import { stmt, uuid, nowIso, type D1PreparedStatement } from "./db.js";
import type { Ctx } from "./context.js";

/**
 * Statements that append ledger rows and refresh the on-hand cache.
 *
 * Each row carries a dedupe key. If the same sale, refund or webhook is
 * processed twice, INSERT OR IGNORE skips the second row, and the cache is
 * recomputed from the ledger rather than incremented, so stock never moves
 * twice for one event.
 */
export function ledgerStatements(
  ctx: Ctx,
  tenantId: string,
  movements: (Movement & { dedupeKey: string; createdAt?: string; batchId?: string })[],
  actor: { userId?: string; deviceId?: string },
): D1PreparedStatement[] {
  const out: D1PreparedStatement[] = [];
  const touched = new Set<string>();
  for (const m of movements) {
    validateMovement(m);
    out.push(
      stmt(
        ctx.db,
        `INSERT OR IGNORE INTO inventory_ledger
           (id, tenant_id, branch_id, product_id, quantity, movement_type, reason, reference_type, reference_id, user_id, device_id, dedupe_key, created_at, synced_at, batch_id)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        uuid(),
        tenantId,
        m.branchId,
        m.productId,
        m.quantity,
        m.type,
        m.reason,
        m.referenceType,
        m.referenceId,
        actor.userId,
        actor.deviceId,
        m.dedupeKey,
        m.createdAt ?? nowIso(),
        nowIso(),
        m.batchId,
      ),
    );
    touched.add(`${m.branchId}|${m.productId}`);
  }
  for (const key of touched) {
    const [branchId, productId] = key.split("|");
    out.push(
      stmt(
        ctx.db,
        `INSERT INTO inventory (tenant_id, branch_id, product_id, on_hand, updated_at)
         VALUES (?1, ?2, ?3, (SELECT COALESCE(SUM(quantity),0) FROM inventory_ledger WHERE tenant_id = ?1 AND branch_id = ?2 AND product_id = ?3), ?4)
         ON CONFLICT (branch_id, product_id) DO UPDATE SET
           on_hand = (SELECT COALESCE(SUM(quantity),0) FROM inventory_ledger WHERE tenant_id = ?1 AND branch_id = ?2 AND product_id = ?3),
           updated_at = ?4`,
        tenantId,
        branchId,
        productId,
        nowIso(),
      ),
    );
  }
  return out;
}

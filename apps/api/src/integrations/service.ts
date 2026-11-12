/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

import { nextRetryDelayMs, shouldApplyStatus, stockActionFor, type DeductionStage, type ExternalOrderStatus } from "@precodes/core";
import { all, first, stmt, uuid, nowIso, type D1PreparedStatement } from "../db.js";
import { decryptSecret, redact, sha256Hex } from "../crypto.js";
import type { Ctx } from "../context.js";
import type { Env } from "../env.js";
import { ledgerStatements } from "../ledger.js";
import { connectorFor } from "./connectors.js";
import { ConnectorNotActivatedError, type NormalizedEvent } from "./types.js";
import { logSecurityEvent } from "../security-center.js";

const MAX_JOB_ATTEMPTS = 8;

function webhookSecret(env: Env, platform: string, environment: string): string | undefined {
  if (environment === "mock") return env.MOCK_WEBHOOK_SECRET;
  return platform === "grabfood" ? env.GRABFOOD_WEBHOOK_SECRET : env.FOODPANDA_WEBHOOK_SECRET;
}

export function logStmt(ctx: Ctx, level: "info" | "warn" | "error", message: string, tenantId: string | null, integrationId: string | null, context: unknown = {}): D1PreparedStatement {
  return stmt(ctx.db, "INSERT INTO integration_logs (id, tenant_id, integration_id, level, message, context, created_at) VALUES (?,?,?,?,?,?,?)", uuid(), tenantId, integrationId, level, message, JSON.stringify(redact(context)), nowIso());
}

export interface WebhookOutcome {
  status: number;
  body: Record<string, unknown>;
}

/**
 * PRD 14.7 / 14.8. The event is stored before it is processed. The unique
 * (platform, environment, event_id) index makes redelivery a no-op, and the
 * unique (integration_id, external_order_id) index keeps one row per order.
 */
export async function receiveWebhook(ctx: Ctx, platform: string, environment: string, req: Request): Promise<WebhookOutcome> {
  if (!["grabfood", "foodpanda"].includes(platform) || !["mock", "sandbox", "production"].includes(environment)) return { status: 404, body: { error: "unknown webhook endpoint" } };
  const raw = await req.text();
  if (raw.length > 512_000) return { status: 413, body: { error: "payload too large" } };
  const connector = connectorFor(platform, environment);
  if (environment === "production" && !connector.productionReady) {
    await logStmt(ctx, "warn", `${platform} production webhook received but the connector is not activated`, null, null).run();
    return { status: 503, body: { error: "connector not activated" } };
  }
  const headers = JSON.stringify(redact(Object.fromEntries(req.headers)));
  const now = nowIso();

  let valid = false;
  try {
    valid = await connector.verifyWebhook(req.headers, raw, webhookSecret(ctx.env, platform, environment));
  } catch (e) {
    if (e instanceof ConnectorNotActivatedError) return { status: 503, body: { error: e.message } };
    throw e;
  }
  if (!valid) {
    await stmt(ctx.db, "INSERT OR IGNORE INTO integration_webhooks (id, platform, environment, event_id, signature_valid, headers, body, status, received_at) VALUES (?,?,?,?,0,?,?, 'rejected', ?)", uuid(), platform, environment, `invalid:${await sha256Hex(raw)}`, headers, raw, now).run();
    await logSecurityEvent(ctx, {
      kind: "webhook_bad_signature",
      severity: "high",
      ip: ctx.ip,
      method: "POST",
      path: `/api/v1/integrations/webhooks/${platform}/${environment}`,
      summary: `Rejected ${platform} (${environment}) webhook with invalid HMAC signature`,
      detail: { provider: platform, environment },
    });
    return { status: 401, body: { error: "signature verification failed" } };
  }

  let event: NormalizedEvent;
  try {
    event = connector.parseWebhook(raw);
  } catch (e) {
    await stmt(ctx.db, "INSERT OR IGNORE INTO integration_webhooks (id, platform, environment, event_id, signature_valid, headers, body, status, last_error, received_at) VALUES (?,?,?,?,1,?,?, 'rejected', ?, ?)", uuid(), platform, environment, `unparseable:${await sha256Hex(raw)}`, headers, raw, (e as Error).message, now).run();
    return { status: 400, body: { error: (e as Error).message } };
  }

  const webhookId = uuid();
  const ins = await stmt(ctx.db, "INSERT OR IGNORE INTO integration_webhooks (id, platform, environment, event_id, signature_valid, headers, body, status, received_at) VALUES (?,?,?,?,1,?,?, 'received', ?)", webhookId, platform, environment, event.eventId, headers, raw, now).run();
  if (!ins.meta.changes) return { status: 200, body: { ok: true, duplicate: true } };

  try {
    const result = await processEvent(ctx, platform, environment, event);
    await stmt(ctx.db, "UPDATE integration_webhooks SET status = 'processed', tenant_id = ?, processed_at = ?, attempts = attempts + 1 WHERE id = ?", result.tenantId, nowIso(), webhookId).run();
    return { status: 200, body: { ok: true, ...result } };
  } catch (e) {
    await stmt(ctx.db, "UPDATE integration_webhooks SET status = 'failed', last_error = ?, attempts = attempts + 1 WHERE id = ?", (e as Error).message, webhookId).run();
    // A 2xx tells the platform the event is stored. Precodes retries it from integration_webhooks.
    return { status: 202, body: { ok: false, stored: true, error: (e as Error).message } };
  }
}

async function processEvent(ctx: Ctx, platform: string, environment: string, e: NormalizedEvent): Promise<{ tenantId: string; orderId?: string; applied?: boolean }> {
  const store = await first<{ tenant_id: string; integration_id: string; branch_id: string | null; status: string; auto_accept: number }>(
    ctx.db,
    `SELECT es.tenant_id, es.integration_id, m.branch_id, i.status, i.auto_accept
       FROM external_stores es JOIN integrations i ON i.id = es.integration_id
       LEFT JOIN integration_branch_mappings m ON m.external_store_row_id = es.id
      WHERE i.platform = ? AND i.environment = ? AND es.external_store_id = ?`,
    platform,
    environment,
    e.externalStoreId,
  );
  if (!store) throw new Error(`external store ${e.externalStoreId} is not linked to any business`);
  if (!store.branch_id) throw new Error(`external store ${e.externalStoreId} is not mapped to a branch`);
  if (store.status === "disconnected") throw new Error("integration is disconnected");

  if (e.kind === "order_created") {
    const o = e.order!;
    const orderId = uuid();
    const now = nowIso();
    const ins = await stmt(
      ctx.db,
      `INSERT OR IGNORE INTO external_orders (id, tenant_id, branch_id, integration_id, platform, environment, external_order_id, short_code, status, customer_name, customer_phone,
         special_instructions, gross_value, platform_discount, merchant_discount, customer_paid, commission, platform_charges, estimated_settlement, raw, placed_at, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?, 'new', ?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      orderId,
      store.tenant_id,
      store.branch_id,
      store.integration_id,
      platform,
      environment,
      o.externalOrderId,
      o.shortCode,
      o.customerName,
      o.customerPhone,
      o.specialInstructions,
      o.grossValue,
      o.platformDiscount,
      o.merchantDiscount,
      o.customerPaid,
      o.commission,
      o.platformCharges,
      o.estimatedSettlement,
      JSON.stringify(redact(o)),
      o.placedAt,
      now,
      now,
    ).run();
    if (!ins.meta.changes) return { tenantId: store.tenant_id, applied: false };

    const mappings = await all<{ external_product_id: string; product_id: string }>(
      ctx.db,
      "SELECT ep.external_product_id, m.product_id FROM external_products ep JOIN external_product_mappings m ON m.external_product_row_id = ep.id WHERE ep.integration_id = ?",
      store.integration_id,
    );
    const writes: D1PreparedStatement[] = o.items.map((it) =>
      stmt(
        ctx.db,
        "INSERT INTO external_order_items (id, tenant_id, external_order_id, external_product_id, product_id, name, quantity, unit_price, modifiers) VALUES (?,?,?,?,?,?,?,?,?)",
        uuid(),
        store.tenant_id,
        orderId,
        it.externalProductId,
        mappings.find((m) => m.external_product_id === it.externalProductId)?.product_id ?? null,
        it.name,
        it.quantity,
        it.unitPrice,
        JSON.stringify(it.modifiers ?? []),
      ),
    );
    const unmapped = o.items.filter((it) => !mappings.some((m) => m.external_product_id === it.externalProductId));
    writes.push(
      stmt(ctx.db, "INSERT INTO external_order_events (id, tenant_id, external_order_id, from_status, to_status, applied, source, created_at) VALUES (?,?,?,NULL,'new',1,'platform',?)", uuid(), store.tenant_id, orderId, now),
      stmt(ctx.db, "INSERT INTO notifications (id, tenant_id, branch_id, kind, message, created_at) VALUES (?,?,?, 'external_order', ?, ?)", uuid(), store.tenant_id, store.branch_id, `New ${platform} order ${o.shortCode ?? o.externalOrderId}${environment !== "production" ? ` [${environment.toUpperCase()}]` : ""}`, now),
      stmt(
        ctx.db,
        `INSERT INTO integration_sync_states (integration_id, tenant_id, last_order_at, last_success_at) VALUES (?,?,?,?)
         ON CONFLICT (integration_id) DO UPDATE SET last_order_at = excluded.last_order_at, last_success_at = excluded.last_success_at`,
        store.integration_id,
        store.tenant_id,
        now,
        now,
      ),
    );
    if (unmapped.length) writes.push(logStmt(ctx, "warn", `order ${o.externalOrderId} has unmapped products; stock will not move for them`, store.tenant_id, store.integration_id, { unmapped: unmapped.map((u) => u.externalProductId) }));
    await ctx.db.batch(writes);
    if (store.auto_accept) await changeOrderStatus(ctx, store.tenant_id, orderId, "accepted", "auto");
    return { tenantId: store.tenant_id, orderId, applied: true };
  }

  const order = await first<{ id: string }>(ctx.db, "SELECT id FROM external_orders WHERE integration_id = ? AND external_order_id = ?", store.integration_id, e.externalOrderId);
  if (!order) throw new Error(`order ${e.externalOrderId} not found; it may arrive later`);
  if (e.kind === "settlement") {
    await stmt(ctx.db, "UPDATE external_orders SET actual_settlement = ?, updated_at = ? WHERE id = ?", e.actualSettlement ?? null, nowIso(), order.id).run();
    return { tenantId: store.tenant_id, orderId: order.id, applied: true };
  }
  const applied = await changeOrderStatus(ctx, store.tenant_id, order.id, e.status!, "platform");
  return { tenantId: store.tenant_id, orderId: order.id, applied };
}

/**
 * Moves an external order to a new status, applies the configured stock rule,
 * and (for merchant actions) queues the status update to the platform.
 * Out-of-order and repeated statuses are recorded but not applied.
 */
export async function changeOrderStatus(ctx: Ctx, tenantId: string, orderId: string, to: ExternalOrderStatus, source: "platform" | "merchant" | "auto", reason?: string): Promise<boolean> {
  const o = await first<{ status: ExternalOrderStatus; branch_id: string; integration_id: string; environment: string; stock_deducted: number; deduction_stage: DeductionStage }>(
    ctx.db,
    "SELECT o.status, o.branch_id, o.integration_id, o.environment, o.stock_deducted, i.deduction_stage FROM external_orders o JOIN integrations i ON i.id = o.integration_id WHERE o.id = ? AND o.tenant_id = ?",
    orderId,
    tenantId,
  );
  if (!o) throw new Error("order not found");
  const now = nowIso();
  const apply = shouldApplyStatus(o.status, to);
  const writes: D1PreparedStatement[] = [
    stmt(ctx.db, "INSERT INTO external_order_events (id, tenant_id, external_order_id, from_status, to_status, applied, source, created_at) VALUES (?,?,?,?,?,?,?,?)", uuid(), tenantId, orderId, o.status, to, apply ? 1 : 0, source, now),
  ];
  if (!apply) {
    await ctx.db.batch(writes);
    return false;
  }
  writes.push(stmt(ctx.db, "UPDATE external_orders SET status = ?, updated_at = ? WHERE id = ?", to, now, orderId));

  const action = stockActionFor(o.deduction_stage, o.status, to, !!o.stock_deducted);
  // Mock orders never move real stock.
  if (action !== "none" && o.environment !== "mock") {
    const items = await all<{ product_id: string | null; quantity: number }>(ctx.db, "SELECT product_id, quantity FROM external_order_items WHERE external_order_id = ?", orderId);
    const mapped = items.filter((i) => i.product_id);
    const tracked = new Set((await all<{ id: string }>(ctx.db, "SELECT id FROM products WHERE tenant_id = ? AND track_stock = 1", tenantId)).map((p) => p.id));
    const movements = mapped
      .filter((i) => tracked.has(i.product_id!))
      .map((i, n) => ({
        productId: i.product_id!,
        branchId: o.branch_id,
        quantity: action === "deduct" ? -i.quantity : i.quantity,
        type: action === "deduct" ? ("external_order" as const) : ("external_order_reversal" as const),
        referenceType: "external_order",
        referenceId: orderId,
        dedupeKey: `ext-${action}:${orderId}:${n}`,
      }));
    writes.push(...ledgerStatements(ctx, tenantId, movements, {}));
    writes.push(stmt(ctx.db, "UPDATE external_orders SET stock_deducted = ? WHERE id = ?", action === "deduct" ? 1 : 0, orderId));
  }

  if (source === "merchant" || source === "auto") {
    writes.push(
      stmt(
        ctx.db,
        "INSERT INTO integration_jobs (id, tenant_id, integration_id, kind, payload, status, next_attempt_at, created_at, updated_at) VALUES (?,?,?, 'push_status', ?, 'queued', ?, ?, ?)",
        uuid(),
        tenantId,
        o.integration_id,
        JSON.stringify({ orderId, status: to, reason }),
        now,
        now,
        now,
      ),
    );
  }
  await ctx.db.batch(writes);
  return true;
}

async function credentialsFor(ctx: Ctx, integrationId: string): Promise<Record<string, string>> {
  const rows = await all<{ kind: string; ciphertext: string; iv: string }>(ctx.db, "SELECT kind, ciphertext, iv FROM integration_credentials WHERE integration_id = ? AND revoked_at IS NULL", integrationId);
  const out: Record<string, string> = {};
  for (const r of rows) out[r.kind] = await decryptSecret(r.ciphertext, r.iv, ctx.env.CREDENTIALS_KEY);
  return out;
}

/** Runs due outbound jobs. Called by the cron trigger and after merchant actions. */
export async function runIntegrationJobs(ctx: Ctx, limit = 25): Promise<{ ran: number }> {
  const jobs = await all<{ id: string; tenant_id: string; integration_id: string; kind: string; payload: string; attempts: number }>(
    ctx.db,
    "SELECT id, tenant_id, integration_id, kind, payload, attempts FROM integration_jobs WHERE status IN ('queued','failed') AND (next_attempt_at IS NULL OR next_attempt_at <= ?) ORDER BY created_at LIMIT ?",
    nowIso(),
    limit,
  );
  for (const job of jobs) {
    // Claim the job; a concurrent runner that loses this update skips it.
    const claim = await stmt(ctx.db, "UPDATE integration_jobs SET status = 'running', updated_at = ? WHERE id = ? AND status IN ('queued','failed')", nowIso(), job.id).run();
    if (!claim.meta.changes) continue;
    const integ = await first<{ platform: string; environment: string }>(ctx.db, "SELECT platform, environment FROM integrations WHERE id = ?", job.integration_id);
    try {
      const payload = JSON.parse(job.payload) as { orderId: string; status: ExternalOrderStatus; reason?: string; items?: { externalProductId: string; available: boolean }[] };
      const connector = connectorFor(integ!.platform, integ!.environment);
      const store = await first<{ external_store_id: string }>(ctx.db, "SELECT external_store_id FROM external_stores WHERE integration_id = ? LIMIT 1", job.integration_id);
      const octx = { environment: integ!.environment as "mock", credentials: await credentialsFor(ctx, job.integration_id), externalStoreId: store?.external_store_id ?? "" };
      if (job.kind === "push_status") {
        const ext = await first<{ external_order_id: string }>(ctx.db, "SELECT external_order_id FROM external_orders WHERE id = ?", payload.orderId);
        await connector.pushStatus(octx, ext!.external_order_id, payload.status, payload.reason);
      } else if (job.kind === "push_availability") {
        await connector.pushAvailability(octx, payload.items ?? []);
      }
      await ctx.db.batch([
        stmt(ctx.db, "UPDATE integration_jobs SET status = 'succeeded', attempts = attempts + 1, last_error = NULL, updated_at = ? WHERE id = ?", nowIso(), job.id),
        stmt(ctx.db, "UPDATE integrations SET status = 'connected', last_error = NULL, updated_at = ? WHERE id = ?", nowIso(), job.integration_id),
      ]);
    } catch (e) {
      const attempts = job.attempts + 1;
      const dead = e instanceof ConnectorNotActivatedError || attempts >= MAX_JOB_ATTEMPTS;
      await ctx.db.batch([
        stmt(ctx.db, "UPDATE integration_jobs SET status = ?, attempts = ?, last_error = ?, next_attempt_at = ?, updated_at = ? WHERE id = ?", dead ? "dead_letter" : "failed", attempts, (e as Error).message, dead ? null : new Date(Date.now() + nextRetryDelayMs(attempts)).toISOString(), nowIso(), job.id),
        stmt(ctx.db, "UPDATE integrations SET status = 'error', last_error = ?, updated_at = ? WHERE id = ?", (e as Error).message, nowIso(), job.integration_id),
        logStmt(ctx, "error", `job ${job.kind} failed: ${(e as Error).message}`, job.tenant_id, job.integration_id, { jobId: job.id, attempts }),
      ]);
    }
  }
  return { ran: jobs.length };
}

/** Re-processes stored webhooks that failed (e.g. a status update that arrived before its order). */
export async function retryFailedWebhooks(ctx: Ctx, limit = 25): Promise<number> {
  const rows = await all<{ id: string; platform: string; environment: string; body: string; attempts: number }>(ctx.db, "SELECT id, platform, environment, body, attempts FROM integration_webhooks WHERE status = 'failed' ORDER BY received_at LIMIT ?", limit);
  for (const w of rows) {
    try {
      const event = connectorFor(w.platform, w.environment).parseWebhook(w.body);
      const r = await processEvent(ctx, w.platform, w.environment, event);
      await stmt(ctx.db, "UPDATE integration_webhooks SET status = 'processed', tenant_id = ?, processed_at = ?, attempts = attempts + 1 WHERE id = ?", r.tenantId, nowIso(), w.id).run();
    } catch (e) {
      await stmt(ctx.db, "UPDATE integration_webhooks SET status = ?, last_error = ?, attempts = attempts + 1 WHERE id = ?", w.attempts + 1 >= MAX_JOB_ATTEMPTS ? "dead_letter" : "failed", (e as Error).message, w.id).run();
    }
  }
  return rows.length;
}

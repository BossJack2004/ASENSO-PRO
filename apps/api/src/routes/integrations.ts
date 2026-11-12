/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

import { EXTERNAL_ORDER_STATUSES } from "@precodes/core";
import { all, first, stmt, uuid, nowIso, isUniqueViolation } from "../db.js";
import { badRequest, conflict, forbidden, json, notFound, readJson, v, type Router } from "../http.js";
import { encryptSecret, hmacHex } from "../crypto.js";
import { assertBranch, auditStmt, branchFilter, requireTenant, type Ctx } from "../context.js";
import { connectorFor } from "../integrations/connectors.js";
import { changeOrderStatus, receiveWebhook, runIntegrationJobs } from "../integrations/service.js";

const MERCHANT_ACTIONS = ["accepted", "rejected", "preparing", "ready_for_pickup", "dispatched", "completed", "cancelled"] as const;

export function registerIntegrationRoutes(r: Router<Ctx>) {
  // Public webhook endpoint. Authenticated by signature, not by user token.
  r.post("/api/v1/integrations/webhooks/:platform/:environment", async (req, ctx, p) => {
    const out = await receiveWebhook(ctx, p.platform, p.environment, req);
    return json(out.body, out.status);
  });

  r.get("/api/v1/integrations", async (_req, ctx) => {
    const a = requireTenant(ctx, "integrations.manage");
    return json(
      await all(
        ctx.db,
        `SELECT i.id, i.platform, i.environment, i.status, i.deduction_stage, i.auto_accept, i.last_error, i.updated_at,
                s.last_order_at, s.last_menu_sync_at, s.menu_sync_status, s.last_success_at,
                (SELECT COUNT(*) FROM integration_jobs j WHERE j.integration_id = i.id AND j.status IN ('queued','running')) AS pending_operations,
                (SELECT COUNT(*) FROM integration_jobs j WHERE j.integration_id = i.id AND j.status IN ('failed','dead_letter')) AS failed_operations,
                (SELECT json_group_array(json_object('externalStoreId', es.external_store_id, 'branchId', m.branch_id))
                   FROM external_stores es LEFT JOIN integration_branch_mappings m ON m.external_store_row_id = es.id WHERE es.integration_id = i.id) AS stores
           FROM integrations i LEFT JOIN integration_sync_states s ON s.integration_id = i.id
          WHERE i.tenant_id = ? ORDER BY i.platform, i.environment`,
        a.tenantId,
      ),
    );
  });

  /** Connect or reauthorize. Credentials are encrypted and never returned. */
  r.post("/api/v1/integrations", async (req, ctx) => {
    const a = requireTenant(ctx, "integrations.manage");
    const b = await readJson(req);
    const platform = v.oneOf(b, "platform", ["grabfood", "foodpanda"] as const);
    const environment = v.oneOf(b, "environment", ["mock", "sandbox", "production"] as const);
    const connector = connectorFor(platform, environment);
    if (environment === "production" && !connector.productionReady) {
      throw forbidden(`${platform} production mode is not available yet. It needs the official API contract, credentials and platform approval.`);
    }
    const creds = (b.credentials ?? {}) as Record<string, unknown>;
    const now = nowIso();
    let integ = await first<{ id: string }>(ctx.db, "SELECT id FROM integrations WHERE tenant_id = ? AND platform = ? AND environment = ?", a.tenantId, platform, environment);
    const stmts = [];
    if (!integ) {
      integ = { id: uuid() };
      stmts.push(
        stmt(ctx.db, "INSERT INTO integrations (id, tenant_id, platform, environment, status, deduction_stage, auto_accept, created_at, updated_at) VALUES (?,?,?,?, 'connected', ?, ?, ?, ?)", integ.id, a.tenantId, platform, environment, v.oneOf(b, "deductionStage", ["on_accept", "on_complete"] as const, { optional: true }) ?? "on_accept", v.bool(b, "autoAccept"), now, now),
      );
    } else {
      stmts.push(stmt(ctx.db, "UPDATE integrations SET status = 'connected', last_error = NULL, updated_at = ? WHERE id = ?", now, integ.id));
    }
    // Rotation: old credentials of the same kind are revoked, not overwritten.
    for (const [kind, value] of Object.entries(creds)) {
      if (typeof value !== "string" || !value) throw badRequest(`credential ${kind} must be a non-empty string`);
      const enc = await encryptSecret(value, ctx.env.CREDENTIALS_KEY);
      stmts.push(stmt(ctx.db, "UPDATE integration_credentials SET revoked_at = ? WHERE integration_id = ? AND kind = ? AND revoked_at IS NULL", now, integ.id, kind));
      stmts.push(stmt(ctx.db, "INSERT INTO integration_credentials (id, tenant_id, integration_id, kind, ciphertext, iv, key_version, created_at) VALUES (?,?,?,?,?,?,1,?)", uuid(), a.tenantId, integ.id, kind, enc.ciphertext, enc.iv, now));
    }
    stmts.push(auditStmt(ctx, "integration.connected", { type: "integration", id: integ.id, after: { platform, environment, credentialKinds: Object.keys(creds) } }));
    await ctx.db.batch(stmts);
    return json({ id: integ.id, platform, environment, status: "connected" }, 201);
  });

  r.patch("/api/v1/integrations/:id", async (req, ctx, p) => {
    const a = requireTenant(ctx, "integrations.manage");
    const b = await readJson(req);
    const status = v.oneOf(b, "status", ["connected", "disconnected"] as const, { optional: true });
    const stage = v.oneOf(b, "deductionStage", ["on_accept", "on_complete"] as const, { optional: true });
    const auto = b.autoAccept === undefined ? undefined : v.bool(b, "autoAccept") ? 1 : 0;
    const stmts = [stmt(ctx.db, "UPDATE integrations SET status = COALESCE(?, status), deduction_stage = COALESCE(?, deduction_stage), auto_accept = COALESCE(?, auto_accept), updated_at = ? WHERE id = ? AND tenant_id = ?", status, stage, auto, nowIso(), p.id, a.tenantId)];
    if (status === "disconnected") stmts.push(stmt(ctx.db, "UPDATE integration_credentials SET revoked_at = ? WHERE integration_id = ? AND revoked_at IS NULL", nowIso(), p.id));
    stmts.push(auditStmt(ctx, "integration.updated", { type: "integration", id: p.id, after: { status, stage, auto } }));
    const res = await ctx.db.batch(stmts);
    if (!res[0].meta.changes) throw notFound("integration");
    return json({ ok: true });
  });

  r.post("/api/v1/integrations/:id/stores", async (req, ctx, p) => {
    const a = requireTenant(ctx, "integrations.manage");
    if (!(await first(ctx.db, "SELECT id FROM integrations WHERE id = ? AND tenant_id = ?", p.id, a.tenantId))) throw notFound("integration");
    const b = await readJson(req);
    const branchId = v.str(b, "branchId");
    await assertBranch(ctx, a, branchId);
    const rowId = uuid();
    try {
      await ctx.db.batch([
        stmt(ctx.db, "INSERT INTO external_stores (id, tenant_id, integration_id, external_store_id, name) VALUES (?,?,?,?,?)", rowId, a.tenantId, p.id, v.str(b, "externalStoreId", { max: 100 }), v.str(b, "name", { optional: true })),
        stmt(ctx.db, "INSERT INTO integration_branch_mappings (tenant_id, external_store_row_id, branch_id) VALUES (?,?,?)", a.tenantId, rowId, branchId),
        auditStmt(ctx, "integration.store_mapped", { type: "integration", id: p.id, after: b }),
      ]);
    } catch (e) {
      if (isUniqueViolation(e)) throw conflict("this external store is already mapped");
      throw e;
    }
    return json({ id: rowId }, 201);
  });

  /** Map external menu items to internal products. External IDs live apart from internal IDs. */
  r.put("/api/v1/integrations/:id/products", async (req, ctx, p) => {
    const a = requireTenant(ctx, "integrations.manage");
    if (!(await first(ctx.db, "SELECT id FROM integrations WHERE id = ? AND tenant_id = ?", p.id, a.tenantId))) throw notFound("integration");
    const stmts = [];
    for (const m of v.arr(await readJson(req), "mappings")) {
      const extId = v.str(m, "externalProductId", { max: 100 });
      const productId = v.str(m, "productId", { optional: true });
      if (productId && !(await first(ctx.db, "SELECT id FROM products WHERE id = ? AND tenant_id = ?", productId, a.tenantId))) throw notFound(`product ${productId}`);
      const existing = await first<{ id: string }>(ctx.db, "SELECT id FROM external_products WHERE integration_id = ? AND external_product_id = ?", p.id, extId);
      const rowId = existing?.id ?? uuid();
      if (!existing) stmts.push(stmt(ctx.db, "INSERT INTO external_products (id, tenant_id, integration_id, external_product_id, name, price) VALUES (?,?,?,?,?,?)", rowId, a.tenantId, p.id, extId, v.str(m, "name"), v.int(m, "price", { optional: true })));
      stmts.push(stmt(ctx.db, "DELETE FROM external_product_mappings WHERE external_product_row_id = ?", rowId));
      if (productId) stmts.push(stmt(ctx.db, "INSERT INTO external_product_mappings (tenant_id, external_product_row_id, product_id, variant_id) VALUES (?,?,?,?)", a.tenantId, rowId, productId, v.str(m, "variantId", { optional: true })));
    }
    stmts.push(auditStmt(ctx, "integration.products_mapped", { type: "integration", id: p.id }));
    await ctx.db.batch(stmts);
    return json({ ok: true });
  });

  /** Products sold on this channel with no external mapping. Shown before menu sync. */
  r.get("/api/v1/integrations/:id/unmapped", async (_req, ctx, p) => {
    const a = requireTenant(ctx, "integrations.manage");
    const integ = await first<{ platform: string }>(ctx.db, "SELECT platform FROM integrations WHERE id = ? AND tenant_id = ?", p.id, a.tenantId);
    if (!integ) throw notFound("integration");
    return json({
      internalWithoutExternal: await all(ctx.db, "SELECT p.id, p.name FROM products p WHERE p.tenant_id = ? AND p.archived_at IS NULL AND p.is_ingredient = 0 AND NOT EXISTS (SELECT 1 FROM external_product_mappings m JOIN external_products ep ON ep.id = m.external_product_row_id WHERE m.product_id = p.id AND ep.integration_id = ?)", a.tenantId, p.id),
      externalWithoutInternal: await all(ctx.db, "SELECT ep.external_product_id, ep.name FROM external_products ep WHERE ep.integration_id = ? AND NOT EXISTS (SELECT 1 FROM external_product_mappings m WHERE m.external_product_row_id = ep.id)", p.id),
    });
  });

  // Unified order inbox ---------------------------------------------------
  r.get("/api/v1/integrations/orders", async (req, ctx) => {
    const a = requireTenant(ctx, "integrations.orders");
    const u = new URL(req.url).searchParams;
    const bf = branchFilter(a, "o.branch_id");
    const orders = await all<{ id: string }>(
      ctx.db,
      `SELECT o.id, o.branch_id, o.platform, o.environment, o.external_order_id, o.short_code, o.status, o.customer_name, o.special_instructions,
              o.gross_value, o.customer_paid, o.placed_at, o.updated_at
         FROM external_orders o WHERE o.tenant_id = ? AND ${bf.sql} AND (? IS NULL OR o.status = ?) AND (? IS NULL OR o.branch_id = ?)
        ORDER BY o.placed_at DESC LIMIT 200`,
      a.tenantId,
      ...bf.params,
      u.get("status"),
      u.get("status"),
      u.get("branchId"),
      u.get("branchId"),
    );
    const ids = orders.map((o) => o.id);
    const items = ids.length ? await all<{ external_order_id: string }>(ctx.db, `SELECT * FROM external_order_items WHERE external_order_id IN (${ids.map(() => "?").join(",")})`, ...ids) : [];
    return json(orders.map((o) => ({ ...o, isTest: (o as unknown as { environment: string }).environment !== "production", items: items.filter((i) => i.external_order_id === o.id) })));
  });

  r.post("/api/v1/integrations/orders/:id/status", async (req, ctx, p) => {
    const a = requireTenant(ctx, "integrations.orders");
    const o = await first<{ branch_id: string }>(ctx.db, "SELECT branch_id FROM external_orders WHERE id = ? AND tenant_id = ?", p.id, a.tenantId);
    if (!o) throw notFound("order");
    await assertBranch(ctx, a, o.branch_id);
    const b = await readJson(req);
    const status = v.oneOf(b, "status", MERCHANT_ACTIONS);
    const reason = v.str(b, "reason", { optional: true, max: 300 });
    if (status === "rejected" && !reason) throw badRequest("a reason is required to reject an order");
    const applied = await changeOrderStatus(ctx, a.tenantId, p.id, status, "merchant", reason);
    if (!applied) throw conflict(`order cannot move to ${status} from its current status`);
    await auditStmt(ctx, "external_order.status", { type: "external_order", id: p.id, after: { status, reason } }).run();
    // Send to the platform now; failures stay queued for retry.
    ctx.waitUntil?.(runIntegrationJobs(ctx, 5));
    return json({ ok: true, status });
  });

  r.get("/api/v1/integrations/:id/logs", async (_req, ctx, p) => {
    const a = requireTenant(ctx, "integrations.manage");
    return json({
      logs: await all(ctx.db, "SELECT level, message, context, created_at FROM integration_logs WHERE tenant_id = ? AND integration_id = ? ORDER BY created_at DESC LIMIT 200", a.tenantId, p.id),
      jobs: await all(ctx.db, "SELECT id, kind, status, attempts, last_error, next_attempt_at, updated_at FROM integration_jobs WHERE tenant_id = ? AND integration_id = ? ORDER BY created_at DESC LIMIT 100", a.tenantId, p.id),
    });
  });

  r.post("/api/v1/integrations/jobs/:id/retry", async (_req, ctx, p) => {
    const a = requireTenant(ctx, "integrations.manage");
    const res = await stmt(ctx.db, "UPDATE integration_jobs SET status = 'queued', next_attempt_at = ?, updated_at = ? WHERE id = ? AND tenant_id = ? AND status IN ('failed','dead_letter')", nowIso(), nowIso(), p.id, a.tenantId).run();
    if (!res.meta.changes) throw notFound("failed job");
    await runIntegrationJobs(ctx, 1);
    return json(await first(ctx.db, "SELECT id, status, attempts, last_error FROM integration_jobs WHERE id = ?", p.id));
  });

  /**
   * Mock mode only: send a signed test order through the real webhook path.
   * Lets a business rehearse the order inbox before platform approval.
   */
  r.post("/api/v1/integrations/:id/test-order", async (req, ctx, p) => {
    const a = requireTenant(ctx, "integrations.manage");
    const integ = await first<{ platform: string; environment: string }>(ctx.db, "SELECT platform, environment FROM integrations WHERE id = ? AND tenant_id = ?", p.id, a.tenantId);
    if (!integ) throw notFound("integration");
    if (integ.environment !== "mock") throw forbidden("test orders can only be created in mock mode");
    const store = await first<{ external_store_id: string }>(ctx.db, "SELECT external_store_id FROM external_stores WHERE integration_id = ? LIMIT 1", p.id);
    if (!store) throw badRequest("map an external store to a branch first");
    const b = await readJson(req);
    const items = v.arr(b, "items").map((it) => ({ externalProductId: v.str(it, "externalProductId"), name: v.str(it, "name"), quantity: v.num(it, "quantity", { positive: true }), unitPrice: v.int(it, "unitPrice", { min: 0 }), modifiers: [] }));
    const gross = items.reduce((s, it) => s + Math.round(it.unitPrice * it.quantity), 0);
    const externalOrderId = `MOCK-${Date.now()}`;
    const body = JSON.stringify({
      eventId: uuid(),
      kind: "order_created",
      externalStoreId: store.external_store_id,
      externalOrderId,
      occurredAt: nowIso(),
      order: { externalOrderId, shortCode: externalOrderId.slice(-4), customerName: "Test Customer", items, grossValue: gross, platformDiscount: 0, merchantDiscount: 0, customerPaid: gross, placedAt: nowIso() },
    });
    const hook = new Request(new URL(`/api/v1/integrations/webhooks/${integ.platform}/mock`, req.url), { method: "POST", body, headers: { "x-precodes-signature": await hmacHex(ctx.env.MOCK_WEBHOOK_SECRET, body) } });
    const out = await receiveWebhook(ctx, integ.platform, "mock", hook);
    return json({ externalOrderId, ...out.body }, out.status);
  });

  r.get("/api/v1/integrations/statuses", async () => json(EXTERNAL_ORDER_STATUSES));
}

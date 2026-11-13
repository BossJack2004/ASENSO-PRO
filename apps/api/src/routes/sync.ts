/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

import { APPEND_ONLY, type EntityKind, type ServerDecision } from "@precodes/core";
import { all, first, stmt, uuid, nowIso } from "../db.js";
import { badRequest, forbidden, json, readJson, v, type Router } from "../http.js";
import { redact } from "../crypto.js";
import { requireTenant, type Ctx } from "../context.js";

export type Dispatch = (req: Request, ctx: Ctx) => Promise<Response>;

const ENTITIES: EntityKind[] = ["category", "sale", "refund", "void", "shift", "cash_movement", "inventory_movement", "expense", "customer", "product", "product_options", "table", "kitchen_ticket", "kitchen_ticket_status", "stay_checkout", "appointment_status", "attendance_punch", "job_order_claim", "membership_activate", "membership_checkin", "record_closed"];

/** Which API call replays each offline operation. All validation lives in those routes. */
function route(entity: EntityKind, op: Record<string, unknown>, p: Record<string, unknown>): { method: string; path: string; body: unknown } {
  switch (entity) {
    case "category":
      return { method: "POST", path: "/api/v1/categories", body: { ...p, id: op.entityId } };
    case "sale":
      return { method: "POST", path: "/api/v1/sales", body: { ...p, idempotencyKey: op.idempotencyKey } };
    case "refund":
      return { method: "POST", path: `/api/v1/sales/${p.saleId}/refunds`, body: { ...p, idempotencyKey: op.idempotencyKey } };
    case "void":
      return { method: "POST", path: `/api/v1/sales/${p.saleId}/void`, body: p };
    case "shift":
      return p.action === "close"
        ? { method: "POST", path: `/api/v1/shifts/${op.entityId}/close`, body: p }
        : { method: "POST", path: "/api/v1/shifts", body: { ...p, id: op.entityId } };
    case "cash_movement":
      return { method: "POST", path: `/api/v1/shifts/${p.shiftId}/cash`, body: { ...p, id: op.entityId } };
    case "inventory_movement":
      return { method: "POST", path: "/api/v1/inventory/movements", body: { ...p, id: op.entityId } };
    case "expense":
      return { method: "POST", path: "/api/v1/expenses", body: { ...p, id: op.entityId } };
    case "customer":
      return { method: "POST", path: "/api/v1/customers", body: { ...p, id: op.entityId } };
    case "table":
      return { method: "POST", path: "/api/v1/tables", body: { ...p, id: op.entityId } };
    case "kitchen_ticket":
      return { method: "POST", path: "/api/v1/kitchen/tickets", body: { ...p, id: op.entityId } };
    case "kitchen_ticket_status":
      return { method: "POST", path: `/api/v1/kitchen/tickets/${op.entityId}/status`, body: p };
    // A tablet that sells a hotel folio or a salon service offline closes the
    // stay or appointment after the sale itself has synced (ops run in order).
    case "stay_checkout":
      return { method: "POST", path: `/api/v1/stays/${op.entityId}/checkout`, body: { saleId: p.saleId } };
    case "attendance_punch":
      return { method: "POST", path: "/api/v1/attendance/punch", body: { ...p, id: op.entityId } };
    case "job_order_claim":
      return { method: "POST", path: `/api/v1/job-orders/${op.entityId}/claim`, body: { saleId: p.saleId } };
    case "membership_activate":
      return { method: "POST", path: `/api/v1/memberships/${op.entityId}/activate`, body: { saleId: p.saleId } };
    // A check-in made offline was already allowed by the tablet's copy of the pass list.
    case "membership_checkin":
      return { method: "POST", path: `/api/v1/memberships/${op.entityId}/checkin`, body: { again: true, branchId: p.branchId } };
    case "record_closed":
      return { method: "POST", path: `/api/v1/records/${p.type}/${op.entityId}/close`, body: { saleId: p.saleId } };
    case "appointment_status":
      return { method: "PATCH", path: `/api/v1/appointments/${op.entityId}`, body: { status: p.status } };
    case "product_options":
      return { method: "PUT", path: `/api/v1/products/${op.entityId}/options`, body: p };
    case "product":
      return op.baseVersion
        ? { method: "PATCH", path: `/api/v1/products/${op.entityId}`, body: { ...p, version: op.baseVersion } }
        : { method: "POST", path: "/api/v1/products", body: { ...p, id: op.entityId } };
  }
}

export function registerSyncRoutes(r: Router<Ctx>, dispatch: Dispatch) {
  /**
   * Devices upload pending operations in the order they were created.
   * Each result tells the device whether it may clear its local copy.
   * A device must never delete a pending operation before receiving
   * applied, duplicate or conflict for it.
   */
  r.post("/api/v1/sync/push", async (req, ctx) => {
    const a = requireTenant(ctx);
    const b = await readJson(req);
    const deviceId = v.str(b, "deviceId");
    if (a.deviceId && a.deviceId !== deviceId) throw forbidden("token belongs to another device");
    const dev = await first<{ status: string; branch_id: string }>(ctx.db, "SELECT status, branch_id FROM registered_devices WHERE id = ? AND tenant_id = ?", deviceId, a.tenantId);
    if (!dev || dev.status !== "active") throw forbidden("device is not registered or has been revoked");
    const ops = v.arr(b, "operations", { max: 100 });

    const results: (ServerDecision & { idempotencyKey: string })[] = [];
    for (const op of ops) {
      const key = v.str(op, "idempotencyKey", { max: 100 });
      const entity = v.oneOf(op, "entity", ENTITIES);
      const entityId = v.str(op, "entityId", { max: 100 });
      const seen = await first(ctx.db, "SELECT result FROM sync_queue WHERE tenant_id = ? AND idempotency_key = ?", a.tenantId, key);
      if (seen) {
        results.push({ idempotencyKey: key, result: "duplicate" });
        continue;
      }
      // Operations default to the branch the device is registered to.
      const target = route(entity, op, { branchId: dev.branch_id, ...(op.payload as Record<string, unknown>), deviceId });
      const inner = new Request(new URL(target.path, req.url), {
        method: target.method,
        headers: { "content-type": "application/json", authorization: req.headers.get("authorization") ?? "" },
        body: JSON.stringify(target.body),
      });
      const res = await dispatch(inner, ctx);
      const body = (await res.json().catch(() => ({}))) as Record<string, unknown> & { error?: { code: string; message: string; details?: { current?: { version: number } } } };

      let decision: ServerDecision;
      if (res.ok) decision = body.duplicate ? { result: "duplicate" } : { result: "applied", version: (body.version as number) ?? undefined };
      else if (res.status === 409 && entity === "product" && body.error?.details?.current) {
        decision = { result: "conflict", serverVersion: body.error.details.current.version, resolution: "server_wins_recorded" };
      } else if (res.status === 409 && /_not_synced$/.test(body.error?.code ?? "")) {
        decision = { result: "rejected", error: body.error!.message, retryable: true };
      } else if (res.status >= 500 || res.status === 429) {
        decision = { result: "rejected", error: body.error?.message ?? `HTTP ${res.status}`, retryable: true };
      } else {
        decision = { result: "rejected", error: body.error?.message ?? `HTTP ${res.status}`, retryable: false };
      }

      const now = nowIso();
      const writes = [];
      if (decision.result !== "rejected") {
        writes.push(stmt(ctx.db, "INSERT OR IGNORE INTO sync_queue (idempotency_key, tenant_id, device_id, entity, entity_id, result, received_at) VALUES (?,?,?,?,?,?,?)", key, a.tenantId, deviceId, entity, entityId, decision.result, now));
      }
      if (decision.result === "conflict" || decision.result === "rejected") {
        writes.push(
          stmt(
            ctx.db,
            "INSERT INTO sync_logs (id, tenant_id, device_id, level, entity, entity_id, message, payload, created_at) VALUES (?,?,?,?,?,?,?,?,?)",
            uuid(),
            a.tenantId,
            deviceId,
            decision.result === "conflict" ? "warn" : decision.retryable ? "warn" : "error",
            entity,
            entityId,
            decision.result === "conflict" ? "server version kept; device change saved for review" : decision.error,
            JSON.stringify(redact(op.payload)),
            now,
          ),
        );
      }
      if (writes.length) await ctx.db.batch(writes);
      results.push({ idempotencyKey: key, ...decision });
      // Stop at the first retryable failure so later operations that depend on it
      // (a refund after its sale) are not attempted out of order.
      if (decision.result === "rejected" && decision.retryable && APPEND_ONLY.has(entity)) break;
    }
    await stmt(ctx.db, "UPDATE registered_devices SET last_seen_at = ? WHERE id = ?", nowIso(), deviceId).run();
    return json({ results, serverTime: nowIso() });
  });

  /**
   * Devices pull cloud-owned data changed since their last cursor.
   * `since=0` returns a full snapshot for a new or restored device.
   */
  r.get("/api/v1/sync/pull", async (req, ctx) => {
    const a = requireTenant(ctx);
    const u = new URL(req.url).searchParams;
    const since = Number(u.get("since") ?? 0);
    if (!Number.isInteger(since) || since < 0) throw badRequest("since must be a non-negative integer");
    const branchId = u.get("branchId");
    const head = await first<{ seq: number | null }>(ctx.db, "SELECT MAX(seq) AS seq FROM change_feed WHERE tenant_id = ?", a.tenantId);
    const cursor = head?.seq ?? 0;

    let changed: { entity: string; ids: string[] }[];
    if (since === 0) {
      changed = [];
    } else {
      const rows = await all<{ entity: string; entity_id: string }>(ctx.db, "SELECT DISTINCT entity, entity_id FROM change_feed WHERE tenant_id = ? AND seq > ? AND seq <= ? LIMIT 5000", a.tenantId, since, cursor);
      const grouped = new Map<string, string[]>();
      for (const r of rows) grouped.set(r.entity, [...(grouped.get(r.entity) ?? []), r.entity_id]);
      changed = [...grouped].map(([entity, ids]) => ({ entity, ids }));
    }
    const pick = async (entity: string, table: string) => {
      if (since === 0) return all(ctx.db, `SELECT * FROM ${table} WHERE tenant_id = ?`, a.tenantId);
      const ids = changed.find((c) => c.entity === entity)?.ids ?? [];
      if (!ids.length) return [];
      return all(ctx.db, `SELECT * FROM ${table} WHERE tenant_id = ? AND id IN (${ids.map(() => "?").join(",")})`, a.tenantId, ...ids);
    };
    const products = await pick("product", "products");
    const productIds = changed.find((c) => c.entity === "product")?.ids;
    const deletedProducts = productIds ? productIds.filter((id) => !products.some((p) => (p as { id: string }).id === id)) : [];

    const out: Record<string, unknown> = {
      cursor,
      full: since === 0,
      products,
      deletedProductIds: deletedProducts,
      categories: await pick("category", "product_categories"),
      customers: await pick("customer", "customers"),
    };
    // Business settings travel on a full pull, and whenever the owner or the Business Builder changed them.
    if (since === 0 || u.get("includeReference") === "1" || changed.some((c) => c.entity === "business")) {
      out.business = await first(ctx.db, "SELECT name, address, tin, business_type, vat_registered, vat_rate_bps, sc_pwd_discount_bps, sc_pwd_vat_exempt, receipt_header, receipt_footer, timezone, enabled_modules, tablet_layout, brand, industry, industry_label FROM businesses WHERE tenant_id = ?", a.tenantId);
    }
    // Options, recipes and photos travel with their product. On a full pull
    // that is every product; otherwise only the products that changed.
    const optionIds = since === 0 ? null : (changed.find((c) => c.entity === "product")?.ids ?? []);
    const forProducts = async (table: string, extra = "") => {
      if (optionIds === null) return all(ctx.db, `SELECT * FROM ${table} WHERE tenant_id = ? ${extra}`, a.tenantId);
      if (!optionIds.length) return [];
      return all(ctx.db, `SELECT * FROM ${table} WHERE tenant_id = ? AND product_id IN (${optionIds.map(() => "?").join(",")}) ${extra}`, a.tenantId, ...optionIds);
    };
    out.optionProductIds = optionIds; // null = full replace; otherwise replace options for these products
    out.variants = await forProducts("product_variants", "AND archived_at IS NULL");
    out.modifiers = await forProducts("product_modifiers", "AND archived_at IS NULL");
    out.recipes = await forProducts("product_recipes");
    out.images = (await forProducts("product_images")).map((i) => ({ id: (i as { id: string }).id, product_id: (i as { product_id: string }).product_id, sort_order: (i as { sort_order: number }).sort_order }));
    if (branchId) {
      // Last-synced stock for display. Devices do not treat this as authoritative while offline.
      out.tables = await all(ctx.db, "SELECT id, label, seats, sort_order, archived_at FROM tables WHERE tenant_id = ? AND branch_id = ?", a.tenantId, branchId);
      out.inventory = await all(ctx.db, "SELECT product_id, on_hand, manually_unavailable, hidden_channels, updated_at FROM inventory WHERE tenant_id = ? AND branch_id = ?", a.tenantId, branchId);
      // Staff who can sign in on this branch's terminals with a PIN while offline.
      const staffRows = await all<{ id: string; permissions: string | null }>(
        ctx.db,
        `SELECT u.id, u.full_name, u.pin_hash, GROUP_CONCAT(rp.permission_code) AS permissions
           FROM users u JOIN user_roles ur ON ur.user_id = u.id JOIN role_permissions rp ON rp.role_id = ur.role_id
          WHERE u.tenant_id = ? AND u.status = 'active' AND u.pin_hash IS NOT NULL
            AND (EXISTS (SELECT 1 FROM user_branch_assignments b WHERE b.user_id = u.id AND b.branch_id = ?)
                 OR EXISTS (SELECT 1 FROM roles r WHERE r.id = ur.role_id AND r.system_role = 'owner'))
          GROUP BY u.id`,
        a.tenantId,
        branchId,
      );
      // Per-person access the owner set on the staff access board applies offline too.
      const overrides = await all<{ user_id: string; permission_code: string; granted: number }>(ctx.db, "SELECT up.user_id, up.permission_code, up.granted FROM user_permissions up JOIN users u ON u.id = up.user_id WHERE u.tenant_id = ?", a.tenantId);
      out.staff = staffRows.map((r) => {
        const set = new Set((r.permissions ?? "").split(",").filter(Boolean));
        for (const o of overrides) if (o.user_id === r.id) (o.granted ? set.add(o.permission_code) : set.delete(o.permission_code));
        return { ...r, permissions: [...set].join(","), exact: true };
      });
    }
    return json(out);
  });

  r.get("/api/v1/sync/logs", async (req, ctx) => {
    const a = requireTenant(ctx, "devices.manage");
    const deviceId = new URL(req.url).searchParams.get("deviceId");
    return json(await all(ctx.db, "SELECT * FROM sync_logs WHERE tenant_id = ? AND (? IS NULL OR device_id = ?) ORDER BY created_at DESC LIMIT 200", a.tenantId, deviceId, deviceId));
  });
}

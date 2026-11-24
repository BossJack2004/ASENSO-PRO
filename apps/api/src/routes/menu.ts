/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

/**
 * Digital menu and QR ordering.
 *
 * The owner prints QR codes: one for the counter, or one per table. A
 * customer scans it, sees the menu with photos and prices, picks items and
 * gets an order code shown as a QR, a barcode and a short number.
 *
 * Fake orders: an order is only a request. Nothing goes to the kitchen and
 * nothing is recorded as a sale until the cashier scans the code and the
 * customer pays. Unpaid orders expire after an hour, each phone may hold only
 * a few open orders, a branch has a cap, and the owner can replace a table's
 * QR if a photo of it is going around.
 */
import { MENU_ORDER_LIMIT_PER_BRANCH, MENU_ORDER_LIMIT_PER_CLIENT, MENU_ORDER_TTL_MIN, codeNumber, makeCode, parseCode, randomToken, type MenuPickLine } from "@precodes/core";
import { all, first, stmt, uuid, nowIso, isUniqueViolation } from "../db.js";
import { HttpError, badRequest, json, notFound, readJson, v, type Router } from "../http.js";
import { assertBranch, auditStmt, requireTenant, type Ctx } from "../context.js";
import { requireModule } from "../modules-gate.js";
import { bucket } from "./media.js";

const expiredBefore = () => new Date(Date.now() - MENU_ORDER_TTL_MIN * 60_000).toISOString();

async function clientHash(ip: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`menu:${ip}`));
  return [...new Uint8Array(d)].slice(0, 12).map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** The QR a menu was opened from, with its business. Inactive or switched-off menus are not found. */
async function qrByToken(ctx: Ctx, token: string) {
  const q = await first<Record<string, any>>(
    ctx.db,
    `SELECT q.*, t.label AS table_label, b.name AS business, b.brand, br.name AS branch, t2.status AS tenant_status
       FROM menu_qr_codes q JOIN businesses b ON b.tenant_id = q.tenant_id JOIN tenants t2 ON t2.id = q.tenant_id
       JOIN branches br ON br.id = q.branch_id LEFT JOIN tables t ON t.id = q.table_id
      WHERE q.token = ? AND q.active = 1`,
    token,
  );
  if (!q || q.tenant_status !== "active") throw notFound("menu");
  return q;
}

export function menuOrderView(o: Record<string, any>) {
  const expired = o.status === "pending" && o.created_at < expiredBefore();
  return { ...o, items: typeof o.items === "string" ? JSON.parse(o.items) : o.items, state: expired ? "expired" : o.status, expires_at: new Date(Date.parse(o.created_at) + MENU_ORDER_TTL_MIN * 60_000).toISOString() };
}

export function registerMenu(r: Router<Ctx>): void {
  // Owner: QR codes ------------------------------------------------------------------
  r.get("/api/v1/menu-qr", async (req, ctx) => {
    const a = requireTenant(ctx, "products.manage");
    await requireModule(ctx, a.tenantId, "digital_menu");
    const branchId = new URL(req.url).searchParams.get("branchId");
    const rows = await all(ctx.db, "SELECT q.*, t.label AS table_label FROM menu_qr_codes q LEFT JOIN tables t ON t.id = q.table_id WHERE q.tenant_id = ? AND (? IS NULL OR q.branch_id = ?) ORDER BY q.table_id IS NOT NULL, q.label", a.tenantId, branchId, branchId);
    const base = (ctx.env.WEB_URL ?? "https://asensopro.online").replace(/\/+$/, "");
    return json(rows.map((q: any) => ({ ...q, url: `${base}/${q.kiosk ? "k" : "m"}/${q.token}` })));
  });

  /** One QR for the counter, or one per table (all tables of the branch with `allTables`). */
  r.post("/api/v1/menu-qr", async (req, ctx) => {
    const a = requireTenant(ctx, "products.manage");
    await requireModule(ctx, a.tenantId, "digital_menu");
    const b = await readJson(req);
    const branchId = v.str(b, "branchId");
    await assertBranch(ctx, a, branchId);
    const now = nowIso();
    const make: { tableId: string | null; label: string }[] = [];
    const kiosk = v.bool(b, "kiosk");
    if (kiosk) {
      make.push({ tableId: null, label: v.str(b, "label", { optional: true, max: 60 }) ?? "Self-order kiosk" });
    } else if (v.bool(b, "allTables")) {
      const tables = await all<{ id: string; label: string }>(ctx.db, "SELECT id, label FROM tables WHERE tenant_id = ? AND branch_id = ? AND id NOT IN (SELECT table_id FROM menu_qr_codes WHERE table_id IS NOT NULL AND active = 1)", a.tenantId, branchId);
      make.push(...tables.map((t) => ({ tableId: t.id, label: `Table ${t.label}` })));
    } else {
      const tableId = v.str(b, "tableId", { optional: true }) ?? null;
      if (tableId && !(await first(ctx.db, "SELECT 1 FROM tables WHERE id = ? AND tenant_id = ? AND branch_id = ?", tableId, a.tenantId, branchId))) throw notFound("table");
      make.push({ tableId, label: v.str(b, "label", { optional: true, max: 60 }) ?? "Counter" });
    }
    if (!make.length) throw badRequest("every table already has a QR");
    await ctx.db.batch([
      ...make.map((m) => stmt(ctx.db, "INSERT INTO menu_qr_codes (id, tenant_id, branch_id, table_id, label, token, ordering, kiosk, created_at) VALUES (?,?,?,?,?,?,?,?,?)", uuid(), a.tenantId, branchId, m.tableId, m.label, randomToken(12), kiosk || v.bool(b, "ordering", true) ? 1 : 0, kiosk ? 1 : 0, now)),
      auditStmt(ctx, "menu_qr.created", { type: "menu_qr", after: { count: make.length, branchId } }),
    ]);
    return json({ created: make.length }, 201);
  });

  r.patch("/api/v1/menu-qr/:id", async (req, ctx, p) => {
    const a = requireTenant(ctx, "products.manage");
    const b = await readJson(req);
    const q = await first(ctx.db, "SELECT id FROM menu_qr_codes WHERE id = ? AND tenant_id = ?", p.id, a.tenantId);
    if (!q) throw notFound("QR");
    await ctx.db.batch([
      stmt(ctx.db, "UPDATE menu_qr_codes SET label = COALESCE(?, label), ordering = COALESCE(?, ordering), active = COALESCE(?, active) WHERE id = ?", v.str(b, "label", { optional: true, max: 60 }) ?? null, b.ordering === undefined ? null : b.ordering ? 1 : 0, b.active === undefined ? null : b.active ? 1 : 0, p.id),
      auditStmt(ctx, "menu_qr.updated", { type: "menu_qr", id: p.id, after: b }),
    ]);
    return json({ ok: true });
  });

  /** New code for a QR whose photo is going around; the old printout stops working. */
  r.post("/api/v1/menu-qr/:id/replace", async (_req, ctx, p) => {
    const a = requireTenant(ctx, "products.manage");
    const q = await first(ctx.db, "SELECT id FROM menu_qr_codes WHERE id = ? AND tenant_id = ?", p.id, a.tenantId);
    if (!q) throw notFound("QR");
    const token = randomToken(12);
    await ctx.db.batch([
      stmt(ctx.db, "UPDATE menu_qr_codes SET token = ? WHERE id = ?", token, p.id),
      stmt(ctx.db, "UPDATE menu_orders SET status = 'cancelled' WHERE qr_id = ? AND status = 'pending'", p.id),
      auditStmt(ctx, "menu_qr.replaced", { type: "menu_qr", id: p.id }),
    ]);
    return json({ token });
  });

  // Public: the menu and placing an order ----------------------------------------------
  r.get("/api/v1/public/menu/:token", async (_req, ctx, p) => {
    const q = await qrByToken(ctx, p.token);
    const products = await all<Record<string, any>>(
      ctx.db,
      `SELECT pr.id, pr.name, pr.selling_price AS price, pr.unit, c.name AS category, c.id AS category_id,
              (SELECT id FROM product_images i WHERE i.product_id = pr.id ORDER BY sort_order LIMIT 1) AS image_id
         FROM products pr LEFT JOIN product_categories c ON c.id = pr.category_id
        WHERE pr.tenant_id = ? AND pr.archived_at IS NULL AND pr.is_ingredient = 0
          AND NOT EXISTS (SELECT 1 FROM inventory i WHERE i.product_id = pr.id AND i.branch_id = ? AND pr.track_stock = 1 AND i.on_hand <= 0)
        ORDER BY c.name, pr.name LIMIT 600`,
      q.tenant_id, q.branch_id,
    );
    const ids = products.map((x) => x.id);
    const variants = ids.length ? await all<Record<string, any>>(ctx.db, `SELECT id, product_id, name, price_delta FROM product_variants WHERE tenant_id = ? AND archived_at IS NULL AND product_id IN (${ids.map(() => "?").join(",")}) ORDER BY sort_order`, q.tenant_id, ...ids) : [];
    const modifiers = ids.length ? await all<Record<string, any>>(ctx.db, `SELECT id, product_id, group_name, name, price_delta, min_select, max_select FROM product_modifiers WHERE tenant_id = ? AND archived_at IS NULL AND product_id IN (${ids.map(() => "?").join(",")}) ORDER BY sort_order`, q.tenant_id, ...ids) : [];
    let brand: Record<string, unknown> = {};
    try { brand = q.brand ? JSON.parse(q.brand) : {}; } catch { /* ignore */ }
    return json({
      business: (brand.displayName as string) ?? q.business,
      brand: { primary: brand.primary, accent: brand.accent, logo: brand.logo },
      branch: q.branch,
      table: q.table_label ? `Table ${q.table_label}` : null,
      label: q.label,
      ordering: !!q.ordering,
      kiosk: !!q.kiosk,
      products: products.map((x) => ({ ...x, variants: variants.filter((vv) => vv.product_id === x.id), modifiers: modifiers.filter((m) => m.product_id === x.id) })),
    });
  });

  r.get("/api/v1/public/menu/:token/images/:imageId", async (_req, ctx, p) => {
    const q = await qrByToken(ctx, p.token);
    const row = await first<{ r2_key: string; content_type: string }>(ctx.db, "SELECT r2_key, content_type FROM product_images WHERE id = ? AND tenant_id = ?", p.imageId, q.tenant_id);
    if (!row) throw notFound("image");
    const obj = await bucket(ctx).get(row.r2_key);
    if (!obj) throw notFound("image file");
    return new Response(await obj.arrayBuffer(), {
      headers: {
        "content-type": row.content_type,
        "content-disposition": "inline",
        "content-security-policy": "default-src 'none'; sandbox",
        "x-content-type-options": "nosniff",
        "cache-control": "public, max-age=86400",
      },
    });
  });

  r.post("/api/v1/public/menu/:token/orders", async (req, ctx, p) => {
    const q = await qrByToken(ctx, p.token);
    if (!q.ordering) throw new HttpError(409, "ordering_off", "This menu is for viewing only. Please order at the counter.");
    const b = await readJson(req);
    const picks = v.arr(b, "items", { max: 40 });
    // A table order is dine-in; otherwise the customer said, or nobody asked.
    const orderType = q.table_id ? "dine_in" : (v.oneOf(b, "orderType", ["dine_in", "takeout"] as const, { optional: true }) ?? null);
    if (!picks.length) throw badRequest("add at least one item");
    const hash = await clientHash(ctx.ip ?? "");
    const since = expiredBefore();
    const mine = await first<{ n: number }>(ctx.db, "SELECT COUNT(*) AS n FROM menu_orders WHERE tenant_id = ? AND client_hash = ? AND status = 'pending' AND created_at > ?", q.tenant_id, hash, since);
    if (!q.kiosk && (mine?.n ?? 0) >= MENU_ORDER_LIMIT_PER_CLIENT) throw new HttpError(429, "too_many_orders", "You have orders waiting for payment. Pay for those at the cashier first.");
    const open = await first<{ n: number }>(ctx.db, "SELECT COUNT(*) AS n FROM menu_orders WHERE tenant_id = ? AND branch_id = ? AND status = 'pending' AND created_at > ?", q.tenant_id, q.branch_id, since);
    if ((open?.n ?? 0) >= MENU_ORDER_LIMIT_PER_BRANCH) throw new HttpError(429, "busy", "The counter has many orders waiting. Please order at the counter.");

    // Prices always come from the menu, never from the phone.
    const lines = [];
    let total = 0;
    for (const raw of picks) {
      const pick: MenuPickLine = { productId: v.str(raw, "productId"), variantId: v.str(raw, "variantId", { optional: true }), modifierIds: (Array.isArray(raw.modifierIds) ? raw.modifierIds : []).map(String).slice(0, 20), quantity: v.int(raw, "quantity", { min: 1, max: 50 }), note: v.str(raw, "note", { optional: true, max: 120 }) };
      const prod = await first<{ name: string; selling_price: number }>(ctx.db, "SELECT name, selling_price FROM products WHERE id = ? AND tenant_id = ? AND archived_at IS NULL AND is_ingredient = 0", pick.productId, q.tenant_id);
      if (!prod) throw notFound("menu item");
      const variant = pick.variantId ? await first<{ name: string; price_delta: number }>(ctx.db, "SELECT name, price_delta FROM product_variants WHERE id = ? AND product_id = ? AND archived_at IS NULL", pick.variantId, pick.productId) : null;
      if (pick.variantId && !variant) throw notFound("size");
      const mods = pick.modifierIds!.length ? await all<{ id: string; name: string; price_delta: number }>(ctx.db, `SELECT id, name, price_delta FROM product_modifiers WHERE product_id = ? AND archived_at IS NULL AND id IN (${pick.modifierIds!.map(() => "?").join(",")})`, pick.productId, ...pick.modifierIds!) : [];
      if (mods.length !== pick.modifierIds!.length) throw notFound("add-on");
      const unitPrice = prod.selling_price + (variant?.price_delta ?? 0);
      const modTotal = mods.reduce((s, m) => s + m.price_delta, 0);
      total += (unitPrice + modTotal) * pick.quantity;
      lines.push({ productId: pick.productId, name: variant ? `${prod.name} (${variant.name})` : prod.name, variantId: pick.variantId, unitPrice, quantity: pick.quantity, modifiers: mods.map((m) => ({ modifierId: m.id, name: m.name, priceDelta: m.price_delta })), note: pick.note });
    }
    const id = uuid(), now = nowIso();
    for (let i = 0; i < 3; i++) {
      const seq = ((await first<{ m: number }>(ctx.db, "SELECT COALESCE(MAX(seq), 0) AS m FROM menu_orders WHERE tenant_id = ?", q.tenant_id))?.m ?? 0) + 1;
      const number = codeNumber("OR", seq), code = makeCode("OR", seq);
      try {
        await ctx.db.batch([stmt(ctx.db, "INSERT INTO menu_orders (id, tenant_id, branch_id, qr_id, table_id, table_label, seq, number, code, items, total, customer_name, note, client_hash, order_type, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
          id, q.tenant_id, q.branch_id, q.id, q.table_id, q.table_label ?? null, seq, number, code, JSON.stringify(lines), total, v.str(b, "name", { optional: true, max: 60 }) ?? null, v.str(b, "note", { optional: true, max: 200 }) ?? null, hash, orderType, now)]);
        return json({ number, code, total, items: lines, orderType, table: q.table_label ? `Table ${q.table_label}` : null, expiresAt: new Date(Date.now() + MENU_ORDER_TTL_MIN * 60_000).toISOString() }, 201);
      } catch (e) {
        if (!isUniqueViolation(e)) throw e;
      }
    }
    throw new HttpError(409, "busy", "Try again.");
  });

  /** The customer's phone checks whether the cashier has confirmed their order. */
  r.get("/api/v1/public/menu-orders/:code", async (_req, ctx, p) => {
    const c = parseCode(decodeURIComponent(p.code));
    if (!c || c.kind !== "menu_order") throw notFound("order");
    const o = await first<Record<string, any>>(ctx.db, "SELECT number, status, total, table_label, created_at, paid_at FROM menu_orders WHERE code = ?", c.code);
    if (!o) throw notFound("order");
    const view = menuOrderView(o);
    return json({ number: o.number, state: view.state, total: o.total, table: o.table_label ? `Table ${o.table_label}` : null, expiresAt: view.expires_at, paidAt: o.paid_at });
  });

  // Cashier ------------------------------------------------------------------------
  r.get("/api/v1/menu-orders", async (req, ctx) => {
    const a = requireTenant(ctx, "pos.sell");
    await requireModule(ctx, a.tenantId, "digital_menu");
    const u = new URL(req.url).searchParams;
    const branchId = u.get("branchId");
    if (!branchId) throw badRequest("branchId is required");
    await assertBranch(ctx, a, branchId);
    const q = u.get("q")?.trim().toUpperCase() || null;
    const rows = await all<Record<string, any>>(
      ctx.db,
      `SELECT * FROM menu_orders WHERE tenant_id = ? AND branch_id = ? AND ((status = 'pending' AND created_at > ?) OR created_at > ?)
         AND (? IS NULL OR number LIKE ? OR table_label LIKE ? OR customer_name LIKE ?) ORDER BY status = 'pending' DESC, created_at DESC LIMIT 200`,
      a.tenantId, branchId, expiredBefore(), new Date(Date.now() - 12 * 3_600_000).toISOString(), q, `%${q}%`, `%${q}%`, `%${q}%`,
    );
    return json(rows.map(menuOrderView));
  });

  /** Typed number at the counter ("OR-000123" or just "123"). */
  r.get("/api/v1/menu-orders/by-number/:n", async (_req, ctx, p) => {
    const a = requireTenant(ctx, "pos.sell");
    const digits = p.n.replace(/\D/g, "");
    if (!digits) throw badRequest("type the order number");
    const o = await first<Record<string, any>>(ctx.db, "SELECT * FROM menu_orders WHERE tenant_id = ? AND seq = ?", a.tenantId, Number(digits));
    if (!o) throw notFound("order");
    return json(menuOrderView(o));
  });

  r.get("/api/v1/menu-orders/:id", async (_req, ctx, p) => {
    const a = requireTenant(ctx, "pos.sell");
    const o = await first<Record<string, any>>(ctx.db, "SELECT * FROM menu_orders WHERE id = ? AND tenant_id = ?", p.id, a.tenantId);
    if (!o) throw notFound("order");
    return json(menuOrderView(o));
  });

  /** After the sale is recorded. Safe to repeat. The app sends this through its queue as record_closed. */
  r.post("/api/v1/records/menu_order/:id/close", async (req, ctx, p) => {
    const a = requireTenant(ctx, "pos.sell");
    const b = await readJson(req);
    const saleId = v.str(b, "saleId", { optional: true }) ?? null;
    const o = await first<{ status: string }>(ctx.db, "SELECT status FROM menu_orders WHERE id = ? AND tenant_id = ?", p.id, a.tenantId);
    if (!o) throw notFound("order");
    if (saleId && !(await first(ctx.db, "SELECT 1 FROM sales WHERE id = ? AND tenant_id = ?", saleId, a.tenantId))) throw notFound("sale");
    if (o.status !== "paid") await ctx.db.batch([stmt(ctx.db, "UPDATE menu_orders SET status = 'paid', paid_at = ?, sale_id = ? WHERE id = ?", nowIso(), saleId, p.id), auditStmt(ctx, "menu_order.paid", { type: "menu_order", id: p.id, after: { saleId } })]);
    return json({ ok: true });
  });

  r.post("/api/v1/menu-orders/:id/cancel", async (_req, ctx, p) => {
    const a = requireTenant(ctx, "pos.sell");
    const o = await first<{ status: string }>(ctx.db, "SELECT status FROM menu_orders WHERE id = ? AND tenant_id = ?", p.id, a.tenantId);
    if (!o) throw notFound("order");
    if (o.status === "paid") throw new HttpError(409, "paid", "This order is already paid. Refund the sale instead.");
    await ctx.db.batch([stmt(ctx.db, "UPDATE menu_orders SET status = 'cancelled' WHERE id = ?", p.id), auditStmt(ctx, "menu_order.cancelled", { type: "menu_order", id: p.id })]);
    return json({ ok: true });
  });
}

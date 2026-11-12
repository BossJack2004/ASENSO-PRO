/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

/**
 * Packs: selling or receiving a product in a bigger unit.
 *
 * A pack is its own product (so it has its own price, barcode and receipt
 * line) that does not keep stock and holds a one-line recipe: "1 Sack of
 * rice = 50 kg of Rice", "1 Tray of eggs = 30 Egg", "1 Bale = 120 Ukay
 * shirt". Selling a pack takes the base product out of stock through the
 * normal recipe rules, online and offline. Receiving a pack adds the base
 * product (see packToBase, used by stock movements).
 */
import { all, first, stmt, uuid, nowIso } from "../db.js";
import { badRequest, forbidden, json, notFound, readJson, v, type Router } from "../http.js";
import { auditStmt, changeFeedStmt, hasAny, requireTenant, type Ctx } from "../context.js";

/** If productId is a pack, the base product and how many base units are in one pack. */
export async function packToBase(ctx: Ctx, tenantId: string, productId: string): Promise<{ baseId: string; factor: number } | null> {
  const p = await first<{ track_stock: number }>(ctx.db, "SELECT track_stock FROM products WHERE id = ? AND tenant_id = ?", productId, tenantId);
  if (!p || p.track_stock) return null;
  const r = await all<{ ingredient_id: string; quantity: number }>(ctx.db, "SELECT ingredient_id, quantity FROM product_recipes WHERE product_id = ? AND tenant_id = ?", productId, tenantId);
  return r.length === 1 ? { baseId: r[0].ingredient_id, factor: r[0].quantity } : null;
}

export function registerPacks(r: Router<Ctx>): void {
  r.get("/api/v1/products/:id/packs", async (_req, ctx, p) => {
    const a = requireTenant(ctx);
    if (!hasAny(a, "pos.sell", "products.view", "products.manage", "inventory.view")) throw forbidden();
    return json(await all(
      ctx.db,
      `SELECT pr.id, pr.name, pr.unit, pr.selling_price, pr.barcode, rc.quantity AS factor FROM product_recipes rc JOIN products pr ON pr.id = rc.product_id
        WHERE rc.tenant_id = ? AND rc.ingredient_id = ? AND pr.track_stock = 0 AND pr.archived_at IS NULL
          AND (SELECT COUNT(*) FROM product_recipes x WHERE x.product_id = pr.id) = 1 ORDER BY rc.quantity`,
      a.tenantId, p.id,
    ));
  });

  r.post("/api/v1/products/:id/packs", async (req, ctx, p) => {
    const a = requireTenant(ctx, "products.manage");
    const b = await readJson(req);
    const base = await first<{ name: string; category_id: string | null; unit: string; track_stock: number; vat_exempt: number; cost_price: number }>(ctx.db, "SELECT name, category_id, unit, track_stock, vat_exempt, cost_price FROM products WHERE id = ? AND tenant_id = ? AND archived_at IS NULL", p.id, a.tenantId);
    if (!base) throw notFound("product");
    if (!base.track_stock) throw badRequest("the base product must keep stock");
    const factor = v.num(b, "factor", { positive: true });
    const unit = v.str(b, "unit", { max: 20 });
    const name = v.str(b, "name", { optional: true, max: 120 }) ?? `${base.name} (${unit} of ${factor} ${base.unit})`;
    const barcode = v.str(b, "barcode", { optional: true, max: 60 }) ?? null;
    const id = uuid(), now = nowIso();
    await ctx.db.batch([
      stmt(ctx.db, "INSERT INTO products (id, tenant_id, category_id, name, barcode, unit, cost_price, selling_price, track_stock, vat_exempt, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,0,?,?,?)", id, a.tenantId, base.category_id, name, barcode, unit, Math.round(base.cost_price * factor), v.int(b, "price", { min: 0 }), base.vat_exempt, now, now),
      stmt(ctx.db, "INSERT INTO product_recipes (tenant_id, product_id, ingredient_id, quantity) VALUES (?,?,?,?)", a.tenantId, id, p.id, factor),
      changeFeedStmt(ctx, a.tenantId, "product", id),
      auditStmt(ctx, "product.pack_created", { type: "product", id, after: { baseId: p.id, factor, unit } }),
    ]);
    return json({ id, name }, 201);
  });
}

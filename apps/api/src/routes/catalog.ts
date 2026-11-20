/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

import { all, first, stmt, uuid, nowIso, isUniqueViolation } from "../db.js";
import { badRequest, conflict, forbidden, json, notFound, readJson, v, type Router } from "../http.js";
import { assertBranch, auditStmt, changeFeedStmt, hasAny, requireTenant, type Ctx } from "../context.js";
import { ledgerStatements } from "../ledger.js";
import { checkPriceTiers, parsePriceTiers, starterCatalog } from "@precodes/core";

/**
 * Adds the starter items for the business's kind of business. Items whose name
 * already exists are skipped, so pressing it twice never duplicates anything.
 */
export async function addStarterItems(ctx: Ctx, tenantId: string): Promise<{ created: number; skipped: number }> {
  const biz = await first<{ industry: string | null; business_type: string }>(ctx.db, "SELECT industry, business_type FROM businesses WHERE tenant_id = ?", tenantId);
  const items = starterCatalog(biz?.industry, biz?.business_type);
  const names = new Set((await all<{ name: string }>(ctx.db, "SELECT name FROM products WHERE tenant_id = ? AND archived_at IS NULL", tenantId)).map((r) => r.name.toLowerCase()));
  const cats = new Map((await all<{ id: string; name: string }>(ctx.db, "SELECT id, name FROM product_categories WHERE tenant_id = ?", tenantId)).map((c) => [c.name.toLowerCase(), c.id]));
  const now = nowIso();
  const stmts: ReturnType<typeof stmt>[] = [];
  let created = 0;
  for (const it of items) {
    if (names.has(it.name.toLowerCase())) continue;
    let catId = cats.get(it.category.toLowerCase());
    if (!catId) {
      catId = uuid();
      cats.set(it.category.toLowerCase(), catId);
      stmts.push(stmt(ctx.db, "INSERT INTO product_categories (id, tenant_id, name, sort_order, updated_at) VALUES (?,?,?,?,?)", catId, tenantId, it.category, cats.size, now), changeFeedStmt(ctx, tenantId, "category", catId));
    }
    const id = uuid();
    stmts.push(
      stmt(ctx.db, "INSERT INTO products (id, tenant_id, category_id, name, unit, selling_price, track_stock, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?)", id, tenantId, catId, it.name, it.unit, it.price, it.service ? 0 : 1, now, now),
      changeFeedStmt(ctx, tenantId, "product", id),
    );
    names.add(it.name.toLowerCase());
    created += 1;
  }
  if (stmts.length) {
    stmts.push(auditStmt(ctx, "products.starter_added", { tenantId, type: "product", after: { created } }));
    await ctx.db.batch(stmts);
  }
  return { created, skipped: items.length - created };
}

const PRODUCT_FIELDS = ["category_id", "name", "sku", "barcode", "unit", "cost_price", "selling_price", "discount_price", "track_stock", "min_stock", "vat_exempt", "is_ingredient", "channel_prices", "is_service", "duration_min", "commission_bps", "track_batches", "rx_required", "classification", "price_tiers"] as const;

function productInput(b: Record<string, unknown>, partial: boolean) {
  const o: Record<string, unknown> = {};
  const has = (k: string) => k in b;
  if (!partial || has("name")) o.name = v.str(b, "name", { max: 150 });
  if (!partial || has("selling_price")) o.selling_price = v.int(b, "selling_price", { min: 0 });
  if (has("category_id")) o.category_id = v.str(b, "category_id", { optional: true });
  if (has("sku")) o.sku = v.str(b, "sku", { optional: true, max: 60 });
  if (has("barcode")) o.barcode = v.str(b, "barcode", { optional: true, max: 60 });
  if (has("unit")) o.unit = v.str(b, "unit", { max: 20 });
  if (has("cost_price")) o.cost_price = v.int(b, "cost_price", { min: 0 });
  if (has("discount_price")) o.discount_price = v.int(b, "discount_price", { optional: true, min: 0 });
  if (has("min_stock")) o.min_stock = v.num(b, "min_stock");
  for (const k of ["track_stock", "vat_exempt", "is_ingredient", "is_service", "track_batches", "rx_required"]) if (has(k)) o[k] = v.bool(b, k) ? 1 : 0;
  if (has("duration_min")) o.duration_min = v.int(b, "duration_min", { optional: true, min: 5, max: 1440 });
  if (has("commission_bps")) o.commission_bps = v.int(b, "commission_bps", { min: 0, max: 10000 });
  if (has("classification")) o.classification = v.str(b, "classification", { optional: true, max: 60 });
  if (has("price_tiers")) {
    if (b.price_tiers === null || (Array.isArray(b.price_tiers) && b.price_tiers.length === 0)) o.price_tiers = null;
    else {
      const t = checkPriceTiers(typeof b.price_tiers === "string" ? parsePriceTiers(b.price_tiers) : b.price_tiers);
      if (typeof t === "string") throw badRequest(t);
      o.price_tiers = JSON.stringify(t);
    }
  }
  if (has("channel_prices")) {
    const cp = b.channel_prices as Record<string, unknown>;
    if (typeof cp !== "object" || cp === null) throw badRequest("channel_prices must be an object");
    for (const [ch, price] of Object.entries(cp)) if (!Number.isInteger(price) || (price as number) < 0) throw badRequest(`channel_prices.${ch} must be centavos`);
    o.channel_prices = JSON.stringify(cp);
  }
  return o;
}

export function registerCatalogRoutes(r: Router<Ctx>) {
  // Categories
  r.get("/api/v1/categories", async (_req, ctx) => {
    const a = requireTenant(ctx, "products.view");
    return json(await all(ctx.db, "SELECT * FROM product_categories WHERE tenant_id = ? AND archived_at IS NULL ORDER BY sort_order, name", a.tenantId));
  });
  r.post("/api/v1/categories", async (req, ctx) => {
    const a = requireTenant(ctx, "products.manage");
    const b = await readJson(req);
    const id = v.str(b, "id", { optional: true, max: 100 }) ?? uuid();
    if (await first(ctx.db, "SELECT id FROM product_categories WHERE id = ? AND tenant_id = ?", id, a.tenantId)) return json({ id, duplicate: true });
    try {
      await ctx.db.batch([
        stmt(ctx.db, "INSERT INTO product_categories (id, tenant_id, name, sort_order, updated_at) VALUES (?,?,?,?,?)", id, a.tenantId, v.str(b, "name", { max: 80 }), v.int(b, "sortOrder", { optional: true }) ?? 0, nowIso()),
        changeFeedStmt(ctx, a.tenantId, "category", id),
      ]);
    } catch (e) {
      if (isUniqueViolation(e)) throw conflict("category already exists");
      throw e;
    }
    return json({ id }, 201);
  });

  // Products
  r.get("/api/v1/products", async (req, ctx) => {
    const a = requireTenant(ctx, "products.view");
    const u = new URL(req.url).searchParams;
    const q = u.get("q");
    const limit = Math.min(Number(u.get("limit") ?? 100), 500);
    const offset = Math.max(Number(u.get("offset") ?? 0), 0);
    const rows = await all(
      ctx.db,
      `SELECT products.*, (SELECT id FROM product_images i WHERE i.product_id = products.id ORDER BY sort_order LIMIT 1) AS image_id,
              (SELECT COUNT(*) FROM product_variants pv WHERE pv.product_id = products.id AND pv.archived_at IS NULL) +
              (SELECT COUNT(*) FROM product_modifiers pm WHERE pm.product_id = products.id AND pm.archived_at IS NULL) AS option_count
         FROM products WHERE tenant_id = ?1
          AND (?2 = 1 OR archived_at IS NULL)
          AND (?3 IS NULL OR name LIKE '%' || ?3 || '%' OR sku = ?3 OR barcode = ?3)
          AND (?4 IS NULL OR category_id = ?4)
        ORDER BY name LIMIT ?5 OFFSET ?6`,
      a.tenantId,
      u.get("includeArchived") === "1" ? 1 : 0,
      q,
      u.get("categoryId"),
      limit,
      offset,
    );
    return json({ items: rows, limit, offset });
  });

  r.get("/api/v1/products/:id", async (_req, ctx, p) => {
    const a = requireTenant(ctx, "products.view");
    const product = await first(ctx.db, "SELECT * FROM products WHERE id = ? AND tenant_id = ?", p.id, a.tenantId);
    if (!product) throw notFound("product");
    return json({
      ...product,
      variants: await all(ctx.db, "SELECT * FROM product_variants WHERE product_id = ? AND tenant_id = ? AND archived_at IS NULL ORDER BY sort_order", p.id, a.tenantId),
      modifiers: await all(ctx.db, "SELECT * FROM product_modifiers WHERE product_id = ? AND tenant_id = ? AND archived_at IS NULL ORDER BY sort_order", p.id, a.tenantId),
      images: await all(ctx.db, "SELECT id, sort_order, content_type FROM product_images WHERE product_id = ? AND tenant_id = ? ORDER BY sort_order", p.id, a.tenantId),
      recipe: await all(ctx.db, "SELECT ingredient_id, quantity FROM product_recipes WHERE product_id = ? AND tenant_id = ?", p.id, a.tenantId),
    });
  });

  r.post("/api/v1/products", async (req, ctx) => {
    const a = requireTenant(ctx, "products.manage");
    const b = await readJson(req);
    const o = productInput(b, false);
    if (o.category_id && !(await first(ctx.db, "SELECT id FROM product_categories WHERE id = ? AND tenant_id = ?", o.category_id, a.tenantId))) throw notFound("category");
    const id = (b.id as string) ?? uuid(); // devices may create products offline with their own UUID
    const now = nowIso();
    const keys = Object.keys(o);
    const stmts = [
      stmt(ctx.db, `INSERT INTO products (id, tenant_id, ${keys.join(", ")}, created_at, updated_at) VALUES (?,?,${keys.map(() => "?").join(",")},?,?)`, id, a.tenantId, ...keys.map((k) => o[k]), now, now),
    ];
    for (const vr of v.arr(b, "variants", { optional: true })) {
      stmts.push(stmt(ctx.db, "INSERT INTO product_variants (id, tenant_id, product_id, name, sku, barcode, price_delta) VALUES (?,?,?,?,?,?,?)", uuid(), a.tenantId, id, v.str(vr, "name"), v.str(vr, "sku", { optional: true }), v.str(vr, "barcode", { optional: true }), v.int(vr, "price_delta", { optional: true }) ?? 0));
    }
    for (const m of v.arr(b, "modifiers", { optional: true })) {
      stmts.push(
        stmt(
          ctx.db,
          "INSERT INTO product_modifiers (id, tenant_id, product_id, group_name, name, price_delta, ingredient_id, ingredient_qty, min_select, max_select) VALUES (?,?,?,?,?,?,?,?,?,?)",
          uuid(),
          a.tenantId,
          id,
          v.str(m, "group_name"),
          v.str(m, "name"),
          v.int(m, "price_delta", { optional: true }) ?? 0,
          v.str(m, "ingredient_id", { optional: true }),
          v.num(m, "ingredient_qty", { optional: true }),
          v.int(m, "min_select", { optional: true }) ?? 0,
          v.int(m, "max_select", { optional: true }) ?? 1,
        ),
      );
    }
    for (const ing of v.arr(b, "recipe", { optional: true })) {
      stmts.push(stmt(ctx.db, "INSERT INTO product_recipes (tenant_id, product_id, ingredient_id, quantity) VALUES (?,?,?,?)", a.tenantId, id, v.str(ing, "ingredient_id"), v.num(ing, "quantity", { positive: true })));
    }
    stmts.push(changeFeedStmt(ctx, a.tenantId, "product", id), auditStmt(ctx, "product.created", { type: "product", id, after: o }));
    try {
      await ctx.db.batch(stmts);
    } catch (e) {
      if (isUniqueViolation(e)) throw conflict("a product with this ID or SKU already exists");
      throw e;
    }
    return json(await first(ctx.db, "SELECT * FROM products WHERE id = ?", id), 201);
  });

  /**
   * Updates require the version the client last saw. A stale version returns
   * 409 with the current row, so two people editing a price offline cannot
   * silently overwrite each other.
   */
  r.patch("/api/v1/products/:id", async (req, ctx, p) => {
    const a = requireTenant(ctx, "products.manage");
    const b = await readJson(req);
    const baseVersion = v.int(b, "version", { min: 1 });
    const before = await first<{ version: number }>(ctx.db, "SELECT * FROM products WHERE id = ? AND tenant_id = ?", p.id, a.tenantId);
    if (!before) throw notFound("product");
    if (before.version !== baseVersion) throw conflict("product was changed by someone else", { current: before });
    const o = productInput(b, true);
    for (const k of Object.keys(o)) if (!(PRODUCT_FIELDS as readonly string[]).includes(k)) delete o[k];
    const keys = Object.keys(o);
    // A recipe, pack or combo sent with the update replaces the old one.
    const recipe = Array.isArray(b.recipe) ? (b.recipe as Record<string, unknown>[]).map((ing) => ({ id: v.str(ing, "ingredient_id"), qty: v.num(ing, "quantity", { positive: true }) })) : null;
    if (recipe?.some((r) => r.id === p.id)) throw badRequest("a product cannot contain itself");
    if (!keys.length && !recipe) throw badRequest("no fields to update");
    const res = await ctx.db.batch([
      stmt(ctx.db, `UPDATE products SET ${[...keys.map((k) => `${k} = ?`), "version = version + 1"].join(", ")}, updated_at = ? WHERE id = ? AND tenant_id = ? AND version = ?`, ...keys.map((k) => o[k]), nowIso(), p.id, a.tenantId, baseVersion),
      ...(recipe ? [stmt(ctx.db, "DELETE FROM product_recipes WHERE product_id = ? AND tenant_id = ?", p.id, a.tenantId), ...recipe.map((r) => stmt(ctx.db, "INSERT INTO product_recipes (tenant_id, product_id, ingredient_id, quantity) VALUES (?,?,?,?)", a.tenantId, p.id, r.id, r.qty))] : []),
      changeFeedStmt(ctx, a.tenantId, "product", p.id),
      auditStmt(ctx, "product.updated", { type: "product", id: p.id, before, after: o }),
    ]);
    if (!res[0].meta.changes) throw conflict("product was changed by someone else");
    return json(await first(ctx.db, "SELECT * FROM products WHERE id = ?", p.id));
  });

  /**
   * Sizes (variants) and add-on groups (modifiers) for a product, sent as the
   * full list. Rows with a known id are updated; rows left out are archived,
   * because past sales and delivery mappings still point at them.
   */
  r.put("/api/v1/products/:id/options", async (req, ctx, p) => {
    const a = requireTenant(ctx, "products.manage");
    if (!(await first(ctx.db, "SELECT id FROM products WHERE id = ? AND tenant_id = ?", p.id, a.tenantId))) throw notFound("product");
    const b = await readJson(req);
    const variants = v.arr(b, "variants", { optional: true, max: 50 });
    const modifiers = v.arr(b, "modifiers", { optional: true, max: 100 });
    const now = nowIso();
    const keepV: string[] = [];
    const keepM: string[] = [];
    const stmts = [];
    for (const [i, x] of variants.entries()) {
      const id = v.str(x, "id", { optional: true, max: 100 }) ?? uuid();
      keepV.push(id);
      stmts.push(
        stmt(
          ctx.db,
          `INSERT INTO product_variants (id, tenant_id, product_id, name, sku, barcode, price_delta, sort_order) VALUES (?,?,?,?,?,?,?,?)
           ON CONFLICT (id) DO UPDATE SET name = excluded.name, sku = excluded.sku, barcode = excluded.barcode, price_delta = excluded.price_delta, sort_order = excluded.sort_order, archived_at = NULL
           WHERE product_variants.tenant_id = excluded.tenant_id`,
          id, a.tenantId, p.id, v.str(x, "name", { max: 60 }), v.str(x, "sku", { optional: true }), v.str(x, "barcode", { optional: true }), v.int(x, "price_delta", { optional: true }) ?? 0, i,
        ),
      );
    }
    for (const [i, x] of modifiers.entries()) {
      const id = v.str(x, "id", { optional: true, max: 100 }) ?? uuid();
      keepM.push(id);
      const min = v.int(x, "min_select", { optional: true, min: 0, max: 20 }) ?? 0;
      const max = v.int(x, "max_select", { optional: true, min: 1, max: 20 }) ?? 1;
      if (min > max) throw badRequest(`min_select is more than max_select for ${String(x.group_name)}`);
      stmts.push(
        stmt(
          ctx.db,
          `INSERT INTO product_modifiers (id, tenant_id, product_id, group_name, name, price_delta, ingredient_id, ingredient_qty, min_select, max_select, sort_order) VALUES (?,?,?,?,?,?,?,?,?,?,?)
           ON CONFLICT (id) DO UPDATE SET group_name = excluded.group_name, name = excluded.name, price_delta = excluded.price_delta, ingredient_id = excluded.ingredient_id,
             ingredient_qty = excluded.ingredient_qty, min_select = excluded.min_select, max_select = excluded.max_select, sort_order = excluded.sort_order, archived_at = NULL
           WHERE product_modifiers.tenant_id = excluded.tenant_id`,
          id, a.tenantId, p.id, v.str(x, "group_name", { max: 60 }), v.str(x, "name", { max: 60 }), v.int(x, "price_delta", { optional: true }) ?? 0,
          v.str(x, "ingredient_id", { optional: true }), v.num(x, "ingredient_qty", { optional: true }), min, max, i,
        ),
      );
    }
    const notIn = (ids: string[]) => (ids.length ? `AND id NOT IN (${ids.map(() => "?").join(",")})` : "");
    stmts.push(
      stmt(ctx.db, `UPDATE product_variants SET archived_at = ? WHERE product_id = ? AND tenant_id = ? AND archived_at IS NULL ${notIn(keepV)}`, now, p.id, a.tenantId, ...keepV),
      stmt(ctx.db, `UPDATE product_modifiers SET archived_at = ? WHERE product_id = ? AND tenant_id = ? AND archived_at IS NULL ${notIn(keepM)}`, now, p.id, a.tenantId, ...keepM),
      stmt(ctx.db, "UPDATE products SET version = version + 1, updated_at = ? WHERE id = ? AND tenant_id = ?", now, p.id, a.tenantId),
      changeFeedStmt(ctx, a.tenantId, "product", p.id),
      auditStmt(ctx, "product.options_set", { type: "product", id: p.id, after: { variants: variants.length, modifiers: modifiers.length } }),
    );
    await ctx.db.batch(stmts);
    return json({
      variants: await all(ctx.db, "SELECT * FROM product_variants WHERE product_id = ? AND tenant_id = ? AND archived_at IS NULL ORDER BY sort_order", p.id, a.tenantId),
      modifiers: await all(ctx.db, "SELECT * FROM product_modifiers WHERE product_id = ? AND tenant_id = ? AND archived_at IS NULL ORDER BY sort_order", p.id, a.tenantId),
    });
  });

  /**
   * Bulk import from a spreadsheet (the dashboard parses the CSV and sends rows).
   * Rows match existing products by SKU, then barcode; matches are updated,
   * others created. Bad rows are reported and skipped; good rows still import.
   */
  r.post("/api/v1/products/starter", async (_req, ctx) => {
    const a = requireTenant(ctx, "products.manage");
    return json(await addStarterItems(ctx, a.tenantId), 201);
  });

  r.post("/api/v1/products/import", async (req, ctx) => {
    const a = requireTenant(ctx, "products.manage");
    const b = await readJson(req);
    const rows = v.arr(b, "rows", { max: 1000 });
    const branchId = v.str(b, "branchId", { optional: true });
    if (branchId) await assertBranch(ctx, a, branchId);
    const importId = uuid();
    const errors: { row: number; message: string }[] = [];
    let created = 0;
    let updated = 0;
    let stocked = 0;

    const cats = new Map((await all<{ id: string; name: string }>(ctx.db, "SELECT id, name FROM product_categories WHERE tenant_id = ?", a.tenantId)).map((c) => [c.name.toLowerCase(), c.id]));
    const existing = await all<{ id: string; sku: string | null; barcode: string | null }>(ctx.db, "SELECT id, sku, barcode FROM products WHERE tenant_id = ? AND archived_at IS NULL", a.tenantId);
    const bySku = new Map(existing.filter((x) => x.sku).map((x) => [x.sku!.toLowerCase(), x.id]));
    const byBarcode = new Map(existing.filter((x) => x.barcode).map((x) => [x.barcode!, x.id]));
    const seenSku = new Set<string>();

    let pending: ReturnType<typeof stmt>[] = [];
    const flush = async () => {
      if (pending.length) await ctx.db.batch(pending);
      pending = [];
    };
    const now = nowIso();

    for (const [i, raw] of rows.entries()) {
      const rowNo = i + 1;
      try {
        const name = v.str(raw, "name", { max: 150 });
        const price = v.int(raw, "selling_price", { min: 0 });
        const sku = v.str(raw, "sku", { optional: true, max: 60 });
        const barcode = v.str(raw, "barcode", { optional: true, max: 60 });
        if (sku) {
          if (seenSku.has(sku.toLowerCase())) throw badRequest(`SKU ${sku} appears twice in the file`);
          seenSku.add(sku.toLowerCase());
        }
        const opening = v.num(raw, "opening_stock", { optional: true });
        if (opening !== undefined && opening < 0) throw badRequest("opening_stock cannot be negative");
        if (opening && !branchId) throw badRequest("pick a branch to import opening stock");
        let categoryId: string | null = null;
        const catName = v.str(raw, "category", { optional: true, max: 80 });
        if (catName) {
          categoryId = cats.get(catName.toLowerCase()) ?? null;
          if (!categoryId) {
            categoryId = uuid();
            cats.set(catName.toLowerCase(), categoryId);
            pending.push(stmt(ctx.db, "INSERT INTO product_categories (id, tenant_id, name, updated_at) VALUES (?,?,?,?)", categoryId, a.tenantId, catName, now), changeFeedStmt(ctx, a.tenantId, "category", categoryId));
          }
        }
        const cols = {
          name,
          selling_price: price,
          cost_price: v.int(raw, "cost_price", { optional: true, min: 0 }) ?? 0,
          unit: v.str(raw, "unit", { optional: true, max: 20 }) ?? "pc",
          min_stock: v.num(raw, "min_stock", { optional: true }) ?? 0,
          track_stock: v.bool(raw, "track_stock", true) ? 1 : 0,
          vat_exempt: v.bool(raw, "vat_exempt", false) ? 1 : 0,
        };
        const match = (sku && bySku.get(sku.toLowerCase())) || (barcode && byBarcode.get(barcode));
        let productId: string;
        if (match) {
          productId = match;
          pending.push(
            stmt(
              ctx.db,
              "UPDATE products SET name = ?, selling_price = ?, cost_price = ?, unit = ?, min_stock = ?, track_stock = ?, vat_exempt = ?, category_id = COALESCE(?, category_id), barcode = COALESCE(?, barcode), version = version + 1, updated_at = ? WHERE id = ? AND tenant_id = ?",
              cols.name, cols.selling_price, cols.cost_price, cols.unit, cols.min_stock, cols.track_stock, cols.vat_exempt, categoryId, barcode, now, productId, a.tenantId,
            ),
          );
          updated++;
        } else {
          productId = uuid();
          pending.push(
            stmt(
              ctx.db,
              "INSERT INTO products (id, tenant_id, category_id, name, sku, barcode, unit, cost_price, selling_price, track_stock, min_stock, vat_exempt, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
              productId, a.tenantId, categoryId, cols.name, sku, barcode, cols.unit, cols.cost_price, cols.selling_price, cols.track_stock, cols.min_stock, cols.vat_exempt, now, now,
            ),
          );
          if (sku) bySku.set(sku.toLowerCase(), productId);
          if (barcode) byBarcode.set(barcode, productId);
          created++;
        }
        pending.push(changeFeedStmt(ctx, a.tenantId, "product", productId));
        if (opening && branchId && cols.track_stock) {
          pending.push(...ledgerStatements(ctx, a.tenantId, [{ productId, branchId, quantity: opening, type: "stock_in", reason: "import", referenceType: "product_import", referenceId: importId, dedupeKey: `import:${importId}:${rowNo}` }], { userId: a.userId }));
          stocked++;
        }
        if (pending.length > 80) await flush();
      } catch (e) {
        errors.push({ row: rowNo, message: (e as Error).message });
      }
    }
    try {
      await flush();
    } catch (e) {
      if (isUniqueViolation(e)) throw conflict("a SKU in the file already belongs to an archived product; restore or rename it", { created, updated });
      throw e;
    }
    await auditStmt(ctx, "product.import", { type: "product_import", id: importId, after: { created, updated, stocked, errors: errors.length } }).run();
    return json({ importId, created, updated, stocked, errors });
  });

  /** Archive by default. Hard delete only when nothing references the product. */
  r.delete("/api/v1/products/:id", async (req, ctx, p) => {
    const a = requireTenant(ctx, "products.manage");
    const product = await first(ctx.db, "SELECT id FROM products WHERE id = ? AND tenant_id = ?", p.id, a.tenantId);
    if (!product) throw notFound("product");
    const hard = new URL(req.url).searchParams.get("hard") === "1";
    if (hard) {
      const used = await first(
        ctx.db,
        "SELECT (SELECT COUNT(*) FROM sale_items WHERE product_id = ?1) + (SELECT COUNT(*) FROM inventory_ledger WHERE product_id = ?1) + (SELECT COUNT(*) FROM purchase_order_items WHERE product_id = ?1) AS n",
        p.id,
      );
      if ((used as { n: number }).n > 0) throw conflict("this product has sales or stock history; archive it instead");
      await ctx.db.batch([
        stmt(ctx.db, "DELETE FROM product_variants WHERE product_id = ?", p.id),
        stmt(ctx.db, "DELETE FROM product_modifiers WHERE product_id = ?", p.id),
        stmt(ctx.db, "DELETE FROM product_recipes WHERE product_id = ?", p.id),
        stmt(ctx.db, "DELETE FROM inventory WHERE product_id = ?", p.id),
        stmt(ctx.db, "DELETE FROM products WHERE id = ? AND tenant_id = ?", p.id, a.tenantId),
        changeFeedStmt(ctx, a.tenantId, "product", p.id),
        auditStmt(ctx, "product.deleted", { type: "product", id: p.id }),
      ]);
    } else {
      await ctx.db.batch([
        stmt(ctx.db, "UPDATE products SET archived_at = ?, version = version + 1, updated_at = ? WHERE id = ? AND tenant_id = ?", nowIso(), nowIso(), p.id, a.tenantId),
        changeFeedStmt(ctx, a.tenantId, "product", p.id),
        auditStmt(ctx, "product.archived", { type: "product", id: p.id }),
      ]);
    }
    return json({ ok: true, deleted: hard });
  });

  // Customers
  r.get("/api/v1/customers", async (req, ctx) => {
    const a = requireTenant(ctx, "customers.manage");
    const q = new URL(req.url).searchParams.get("q");
    return json(await all(ctx.db, "SELECT * FROM customers WHERE tenant_id = ?1 AND (?2 IS NULL OR name LIKE '%' || ?2 || '%' OR contact_number LIKE '%' || ?2 || '%') ORDER BY name LIMIT 200", a.tenantId, q));
  });

  r.post("/api/v1/customers", async (req, ctx) => {
    const a = requireTenant(ctx, "customers.manage");
    const b = await readJson(req);
    const id = (b.id as string) ?? uuid();
    const now = nowIso();
    const scType = v.oneOf(b, "sc_pwd_type", ["SC", "PWD"] as const, { optional: true });
    await ctx.db.batch([
      stmt(
        ctx.db,
        "INSERT INTO customers (id, tenant_id, name, contact_number, email, address, notes, discount_bps, sc_pwd_type, sc_pwd_id, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
        id,
        a.tenantId,
        v.str(b, "name", { max: 120 }),
        v.str(b, "contact_number", { optional: true, max: 30 }),
        v.str(b, "email", { optional: true, max: 254 }),
        v.str(b, "address", { optional: true }),
        v.str(b, "notes", { optional: true, max: 1000 }),
        v.int(b, "discount_bps", { optional: true, min: 0, max: 10000 }) ?? 0,
        scType,
        scType ? v.str(b, "sc_pwd_id", { max: 40 }) : null,
        now,
        now,
      ),
      changeFeedStmt(ctx, a.tenantId, "customer", id),
    ]);
    return json({ id }, 201);
  });

  r.get("/api/v1/customers/:id/history", async (_req, ctx, p) => {
    const a = requireTenant(ctx, "customers.manage");
    return json(await all(ctx.db, "SELECT id, doc_number, total, status, local_created_at FROM sales WHERE tenant_id = ? AND customer_id = ? ORDER BY local_created_at DESC LIMIT 100", a.tenantId, p.id));
  });

  // Suki points ------------------------------------------------------------
  r.get("/api/v1/customers/:id/points", async (_req, ctx, p) => {
    const a = requireTenant(ctx, "customers.manage");
    const c = await first<{ loyalty_points: number }>(ctx.db, "SELECT loyalty_points FROM customers WHERE id = ? AND tenant_id = ?", p.id, a.tenantId);
    if (!c) throw notFound("customer");
    const history = await all(ctx.db, "SELECT points_delta, note, sale_id, created_at FROM customer_transactions WHERE tenant_id = ? AND customer_id = ? AND points_delta <> 0 ORDER BY created_at DESC LIMIT 100", a.tenantId, p.id);
    return json({ points: c.loyalty_points, history });
  });

  /** Give or use points by hand, for example a free coffee for 50 points. */
  r.post("/api/v1/customers/:id/points", async (req, ctx, p) => {
    const a = requireTenant(ctx, "customers.manage");
    const b = await readJson(req);
    const delta = v.int(b, "delta", { min: -1_000_000, max: 1_000_000 });
    if (delta === 0) throw badRequest("delta must not be zero");
    const note = v.str(b, "note", { max: 200 });
    const c = await first<{ loyalty_points: number }>(ctx.db, "SELECT loyalty_points FROM customers WHERE id = ? AND tenant_id = ?", p.id, a.tenantId);
    if (!c) throw notFound("customer");
    if (c.loyalty_points + delta < 0) throw badRequest(`only ${c.loyalty_points} points available`);
    const now = nowIso();
    await ctx.db.batch([
      stmt(ctx.db, "INSERT INTO customer_transactions (id, tenant_id, customer_id, points_delta, amount, note, created_at) VALUES (?,?,?,?,0,?,?)", uuid(), a.tenantId, p.id, delta, note, now),
      stmt(ctx.db, "UPDATE customers SET loyalty_points = loyalty_points + ?, updated_at = ? WHERE id = ? AND tenant_id = ?", delta, now, p.id, a.tenantId),
      changeFeedStmt(ctx, a.tenantId, "customer", p.id),
      auditStmt(ctx, "customer.points", { type: "customer", id: p.id, before: { points: c.loyalty_points }, after: { delta, note } }),
    ]);
    return json({ points: c.loyalty_points + delta });
  });

  // Suppliers
  r.get("/api/v1/suppliers", async (_req, ctx) => {
    const a = requireTenant(ctx);
    if (!hasAny(a, "suppliers.manage", "purchases.manage")) throw forbidden();
    return json(await all(ctx.db, "SELECT * FROM suppliers WHERE tenant_id = ? AND archived_at IS NULL ORDER BY name", a.tenantId));
  });
  r.post("/api/v1/suppliers", async (req, ctx) => {
    const a = requireTenant(ctx, "suppliers.manage");
    const b = await readJson(req);
    const id = uuid();
    await ctx.db.batch([
      stmt(
        ctx.db,
        "INSERT INTO suppliers (id, tenant_id, name, contact_person, contact_number, email, address, tin, created_at) VALUES (?,?,?,?,?,?,?,?,?)",
        id,
        a.tenantId,
        v.str(b, "name", { max: 150 }),
        v.str(b, "contact_person", { optional: true }),
        v.str(b, "contact_number", { optional: true }),
        v.str(b, "email", { optional: true }),
        v.str(b, "address", { optional: true }),
        v.str(b, "tin", { optional: true }),
        nowIso(),
      ),
      auditStmt(ctx, "supplier.created", { type: "supplier", id }),
    ]);
    return json({ id }, 201);
  });
}

import { all, first, stmt, uuid, nowIso, isUniqueViolation } from "../db.js";
import { badRequest, conflict, json, notFound, readJson, v, type Router } from "../http.js";
import { auditStmt, changeFeedStmt, requireTenant, type Ctx } from "../context.js";

const PRODUCT_FIELDS = ["category_id", "name", "sku", "barcode", "unit", "cost_price", "selling_price", "discount_price", "track_stock", "min_stock", "vat_exempt", "is_ingredient", "channel_prices"] as const;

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
  for (const k of ["track_stock", "vat_exempt", "is_ingredient"]) if (has(k)) o[k] = v.bool(b, k) ? 1 : 0;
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
      `SELECT * FROM products WHERE tenant_id = ?1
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
      variants: await all(ctx.db, "SELECT * FROM product_variants WHERE product_id = ? AND tenant_id = ? AND archived_at IS NULL", p.id, a.tenantId),
      modifiers: await all(ctx.db, "SELECT * FROM product_modifiers WHERE product_id = ? AND tenant_id = ?", p.id, a.tenantId),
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
    if (!keys.length) throw badRequest("no fields to update");
    const res = await ctx.db.batch([
      stmt(ctx.db, `UPDATE products SET ${keys.map((k) => `${k} = ?`).join(", ")}, version = version + 1, updated_at = ? WHERE id = ? AND tenant_id = ? AND version = ?`, ...keys.map((k) => o[k]), nowIso(), p.id, a.tenantId, baseVersion),
      changeFeedStmt(ctx, a.tenantId, "product", p.id),
      auditStmt(ctx, "product.updated", { type: "product", id: p.id, before, after: o }),
    ]);
    if (!res[0].meta.changes) throw conflict("product was changed by someone else");
    return json(await first(ctx.db, "SELECT * FROM products WHERE id = ?", p.id));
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

  // Suppliers
  r.get("/api/v1/suppliers", async (_req, ctx) => {
    const a = requireTenant(ctx, "suppliers.manage");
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

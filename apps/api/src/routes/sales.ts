/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

import { depositPaymentStmts } from "./codes-jobs.js";
import { loyaltyPointsEarned,
  applyPayments,
  computeCart,
  saleMovements,
  summarizeShift,
  ORDER_CHANNELS,
  type CartLine,
  type Discount,
  type PaymentInput,
  type ScPwdClaim,
  type TaxConfig,
  type CashMovement,
} from "@precodes/core";
import { all, first, stmt, uuid, nowIso, isUniqueViolation, type D1PreparedStatement } from "../db.js";
import { HttpError, badRequest, conflict, forbidden, json, notFound, readJson, v, type Router } from "../http.js";
import { verifyPassword, sha256Hex } from "../crypto.js";
import { assertBranch, auditStmt, branchFilter, canAccessBranch, requireTenant, type Auth, type Ctx } from "../context.js";
import { ledgerStatements } from "../ledger.js";
import { currentLicense } from "./licensing.js";

type Obj = Record<string, unknown>;
type TenantAuth = Auth & { tenantId: string };

export async function taxConfig(ctx: Ctx, tenantId: string): Promise<TaxConfig> {
  const b = await first<{ vat_registered: number; vat_rate_bps: number; sc_pwd_discount_bps: number; sc_pwd_vat_exempt: number }>(
    ctx.db,
    "SELECT vat_registered, vat_rate_bps, sc_pwd_discount_bps, sc_pwd_vat_exempt FROM businesses WHERE tenant_id = ?",
    tenantId,
  );
  if (!b) throw notFound("business");
  return { vatRegistered: !!b.vat_registered, vatRateBps: b.vat_rate_bps, scPwdDiscountBps: b.sc_pwd_discount_bps, scPwdVatExempt: !!b.sc_pwd_vat_exempt };
}

/** A manager approves an action at the cashier's terminal by entering their PIN. */
export async function verifyApprover(ctx: Ctx, a: TenantAuth, perm: string, body: Obj): Promise<string> {
  if (a.permissions.has(perm)) return a.userId;
  const approverId = v.str(body, "approverId", { optional: true });
  const pin = v.str(body, "approverPin", { optional: true });
  if (!approverId || !pin) throw forbidden(`this action needs approval from a user with ${perm}`);
  const u = await first<{ pin_hash: string | null; status: string }>(ctx.db, "SELECT pin_hash, status FROM users WHERE id = ? AND tenant_id = ?", approverId, a.tenantId);
  if (!u?.pin_hash || u.status !== "active" || !(await verifyPassword(pin, u.pin_hash))) throw forbidden("approver PIN is incorrect");
  const has = await first(
    ctx.db,
    `SELECT 1 FROM user_roles ur JOIN role_permissions rp ON rp.role_id = ur.role_id WHERE ur.user_id = ? AND rp.permission_code = ?
     UNION SELECT 1 FROM user_permissions WHERE user_id = ? AND permission_code = ? AND granted = 1`,
    approverId,
    perm,
    approverId,
    perm,
  );
  if (!has) throw forbidden(`approver does not have ${perm}`);
  return approverId;
}

/** Append an electronic journal entry. Each hash covers the previous one, so any edit breaks the chain. */
async function journalStmt(ctx: Ctx, tenantId: string, deviceId: string, docType: string, docNumber: string, content: unknown): Promise<D1PreparedStatement> {
  const prev = await first<{ hash: string }>(ctx.db, "SELECT hash FROM electronic_journal_entries WHERE tenant_id = ? AND device_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 1", tenantId, deviceId);
  const prevHash = prev?.hash ?? "GENESIS";
  const body = JSON.stringify(content);
  return stmt(
    ctx.db,
    "INSERT INTO electronic_journal_entries (id, tenant_id, device_id, doc_type, doc_number, content, prev_hash, hash, created_at) VALUES (?,?,?,?,?,?,?,?,?)",
    uuid(),
    tenantId,
    deviceId,
    docType,
    docNumber,
    body,
    prevHash,
    await sha256Hex(prevHash + body),
    nowIso(),
  );
}

function sequenceStmt(ctx: Ctx, tenantId: string, deviceId: string, docType: string, docNumber: string): D1PreparedStatement {
  const seq = Number(docNumber.split("-").pop());
  return stmt(
    ctx.db,
    `INSERT INTO receipt_sequences (tenant_id, device_id, doc_type, last_value) VALUES (?,?,?,?)
     ON CONFLICT (tenant_id, device_id, doc_type) DO UPDATE SET last_value = MAX(last_value, excluded.last_value)`,
    tenantId,
    deviceId,
    docType,
    seq,
  );
}

/**
 * Pharmacy first-expiry-first-out. For products with track_batches, a sale's
 * deduction is split across that branch's batches, earliest expiry first,
 * skipping expired batches. Whatever is left (no batch recorded, or only
 * expired stock) stays unbatched so the sale still records; the expiry
 * report shows the gap.
 */
export async function allocateBatches<M extends { productId: string; quantity: number }>(ctx: Ctx, tenantId: string, branchId: string, movements: M[], onDate: string): Promise<(M & { batchId?: string })[]> {
  const batched = new Set(
    (await all<{ id: string }>(ctx.db, `SELECT id FROM products WHERE tenant_id = ? AND track_batches = 1 AND id IN (${movements.map(() => "?").join(",") || "''"})`, tenantId, ...movements.map((m) => m.productId))).map((r) => r.id),
  );
  const out: (M & { batchId?: string })[] = [];
  for (const m of movements) {
    if (!batched.has(m.productId) || m.quantity >= 0) {
      out.push(m);
      continue;
    }
    const batches = await all<{ id: string; remaining: number }>(
      ctx.db,
      `SELECT b.id, COALESCE((SELECT SUM(quantity) FROM inventory_ledger l WHERE l.batch_id = b.id), 0) AS remaining
         FROM product_batches b WHERE b.tenant_id = ? AND b.branch_id = ? AND b.product_id = ? AND b.expiry_date >= ?
        ORDER BY b.expiry_date, b.created_at`,
      tenantId,
      branchId,
      m.productId,
      onDate,
    );
    let need = -m.quantity;
    for (const bt of batches) {
      if (need <= 1e-9) break;
      if (bt.remaining <= 1e-9) continue;
      const take = Math.min(need, bt.remaining);
      out.push({ ...m, quantity: -take, batchId: bt.id });
      need -= take;
    }
    if (need > 1e-9) out.push({ ...m, quantity: -Math.round(need * 1000) / 1000 });
  }
  return out;
}

export interface SaleResult {
  saleId: string;
  docNumber: string;
  total: number;
  change: number;
  duplicate: boolean;
}

/**
 * Record a completed sale. Used by the online POS endpoint and by offline sync.
 *
 * The device sends the prices it charged. The server recomputes every total
 * with the shared core library and the business's tax settings and refuses
 * the sale if the device's total differs, so a bug on one platform cannot
 * produce a receipt that disagrees with the books.
 */
export async function recordSale(ctx: Ctx, a: TenantAuth, b: Obj): Promise<SaleResult> {
  const idempotencyKey = v.str(b, "idempotencyKey", { max: 100 });
  const dup = await first<{ id: string; doc_number: string; total: number; change_due: number }>(ctx.db, "SELECT id, doc_number, total, change_due FROM sales WHERE tenant_id = ? AND idempotency_key = ?", a.tenantId, idempotencyKey);
  if (dup) return { saleId: dup.id, docNumber: dup.doc_number, total: dup.total, change: dup.change_due, duplicate: true };

  if (!a.permissions.has("pos.sell")) throw forbidden("missing permission pos.sell");
  const branchId = v.str(b, "branchId");
  await assertBranch(ctx, a, branchId);
  const deviceId = v.str(b, "deviceId");
  if (a.deviceId && a.deviceId !== deviceId) throw forbidden("sale belongs to a different device");
  const device = await first<{ branch_id: string; terminal_code: string; status: string }>(ctx.db, "SELECT branch_id, terminal_code, status FROM registered_devices WHERE id = ? AND tenant_id = ?", deviceId, a.tenantId);
  if (!device) throw notFound("device");
  if (device.branch_id !== branchId) throw badRequest("device is registered to another branch");

  // A device that is offline keeps selling under its last signed license token,
  // so a sale created before a suspension or expiry is still accepted on sync.
  // Only sales created after the license stopped allowing sales are refused.
  const localCreatedAt = v.str(b, "localCreatedAt");
  const soldAt = Date.parse(localCreatedAt);
  if (Number.isNaN(soldAt)) throw badRequest("localCreatedAt must be an ISO timestamp");
  const lic = await currentLicense(ctx, a.tenantId);
  if (lic.status === "unused") throw forbidden("license is not activated");
  if ((lic.status === "suspended" || lic.status === "cancelled") && soldAt > Date.parse(lic.updated_at)) {
    throw forbidden(`license was ${lic.status} before this sale was made`);
  }
  if (soldAt > Date.parse(lic.expires_at) + lic.renewal_grace_days * 86_400_000) {
    throw forbidden("subscription had expired before this sale was made");
  }

  const docNumber = v.str(b, "docNumber", { max: 40 });
  if (!docNumber.startsWith(`SI-${device.terminal_code}-`) || !/-\d{8}$/.test(docNumber)) throw badRequest(`docNumber must look like SI-${device.terminal_code}-00000001`);

  const channel = v.oneOf(b, "channel", ORDER_CHANNELS);
  const shiftId = v.str(b, "shiftId", { optional: true });
  if (shiftId) {
    const shift = await first<{ cashier_id: string }>(ctx.db, "SELECT cashier_id FROM cashier_shifts WHERE id = ? AND tenant_id = ? AND branch_id = ?", shiftId, a.tenantId, branchId);
    if (!shift) throw new HttpError(409, "shift_not_synced", "the shift for this sale has not synced yet");
  }
  const customerId = v.str(b, "customerId", { optional: true });
  if (customerId && !(await first(ctx.db, "SELECT id FROM customers WHERE id = ? AND tenant_id = ?", customerId, a.tenantId))) throw new HttpError(409, "customer_not_synced", "the customer for this sale has not synced yet");

  // Lines
  const rawLines = v.arr(b, "lines", { max: 300 });
  if (!rawLines.length) throw badRequest("a sale needs at least one line");
  const productIds = [...new Set(rawLines.map((l) => v.str(l, "productId")))];
  const products = await all<{ id: string; name: string; cost_price: number; vat_exempt: number; rx_required: number }>(
    ctx.db,
    `SELECT id, name, cost_price, vat_exempt, rx_required FROM products WHERE tenant_id = ? AND id IN (${productIds.map(() => "?").join(",")})`,
    a.tenantId,
    ...productIds,
  );
  const byId = new Map(products.map((p) => [p.id, p]));
  const lines: (CartLine & { itemId: string; variantId?: string; modifiers: Obj[]; unitCost: number; staffId?: string })[] = rawLines.map((l, i) => {
    const productId = v.str(l, "productId");
    const p = byId.get(productId);
    if (!p) throw new HttpError(409, "product_not_synced", `product ${productId} is not on the server`);
    const modifiers = v.arr(l, "modifiers", { optional: true, max: 30 });
    const discount = l.discount as Discount | undefined;
    if (discount && !a.permissions.has("pos.discount.apply")) throw forbidden("missing permission pos.discount.apply");
    return {
      lineId: v.str(l, "lineId", { optional: true }) ?? String(i),
      // Devices send their own sale item IDs so an offline refund can reference them.
      itemId: v.str(l, "itemId", { optional: true, max: 100 }) ?? uuid(),
      productId,
      variantId: v.str(l, "variantId", { optional: true }),
      name: v.str(l, "name", { optional: true }) ?? p.name,
      unitPrice: v.int(l, "unitPrice", { min: 0 }),
      quantity: v.num(l, "quantity", { positive: true }),
      modifierTotal: modifiers.reduce((s, m) => s + (v.int(m, "priceDelta", { optional: true }) ?? 0), 0),
      vatExempt: !!p.vat_exempt,
      discount,
      modifiers,
      unitCost: p.cost_price,
      staffId: v.str(l, "staffId", { optional: true, max: 100 }),
    };
  });
  // Pharmacy: prescription medicines need the prescription reference recorded on the sale.
  const rxReference = v.str(b, "rxReference", { optional: true, max: 200 });
  if (!rxReference && lines.some((l) => byId.get(l.productId)?.rx_required)) {
    throw badRequest("this sale has prescription medicine; enter the prescription reference (doctor, PRC no., Rx date)");
  }
  const staffIds = [...new Set(lines.map((l) => l.staffId).filter(Boolean))] as string[];
  if (staffIds.length) {
    const found = await all<{ id: string }>(ctx.db, `SELECT id FROM users WHERE tenant_id = ? AND id IN (${staffIds.map(() => "?").join(",")})`, a.tenantId, ...staffIds);
    if (found.length !== staffIds.length) throw badRequest("a line names a staff member who is not in this business");
  }

  const orderDiscount = b.orderDiscount as Discount | undefined;
  // A cashier may apply exactly the discount on the quotation being sold, without discount rights.
  const fromQuote = v.str(b, "fromQuote", { optional: true });
  const quoteDiscount = fromQuote ? (await first<{ discount: number }>(ctx.db, "SELECT discount FROM quotations WHERE id = ? AND tenant_id = ?", fromQuote, a.tenantId))?.discount : undefined;
  const quoteOk = orderDiscount?.kind === "fixed" && quoteDiscount !== undefined && orderDiscount.amount === quoteDiscount;
  if (orderDiscount && !quoteOk && !a.permissions.has("pos.discount.apply")) throw forbidden("missing permission pos.discount.apply");
  const scPwd = (b.scPwd as ScPwdClaim[] | undefined) ?? [];

  let totals;
  try {
    totals = computeCart({ lines, orderDiscount, scPwd }, await taxConfig(ctx, a.tenantId));
  } catch (e) {
    throw badRequest((e as Error).message);
  }
  const clientTotal = v.int(b, "clientTotal", { optional: true });
  if (clientTotal !== undefined && clientTotal !== totals.total) {
    throw new HttpError(422, "total_mismatch", `device total ${clientTotal} does not match server total ${totals.total}`, { serverTotals: totals });
  }

  let pay;
  try {
    pay = applyPayments(totals.total, (b.payments as PaymentInput[]) ?? []);
  } catch (e) {
    throw badRequest((e as Error).message);
  }

  const saleId = v.str(b, "id", { optional: true }) ?? uuid();
  const now = nowIso();
  const s: D1PreparedStatement[] = [];
  s.push(
    stmt(
      ctx.db,
      `INSERT INTO sales (id, tenant_id, branch_id, device_id, cashier_id, shift_id, customer_id, idempotency_key, doc_number, channel, external_order_id, status,
         gross_sales, line_discounts, sc_pwd_discount, sc_pwd_vat_removed, order_discount, vatable_sales, vat_amount, vat_exempt_sales, total, paid, change_due, notes,
         local_created_at, synced_at, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?, 'completed', ?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      saleId,
      a.tenantId,
      branchId,
      deviceId,
      v.str(b, "cashierId", { optional: true }) ?? a.userId,
      shiftId,
      customerId,
      idempotencyKey,
      docNumber,
      channel,
      v.str(b, "externalOrderId", { optional: true }),
      totals.grossSales,
      totals.lineDiscounts,
      totals.scPwdDiscount,
      totals.scPwdVatRemoved,
      totals.orderDiscount,
      totals.vatableSales,
      totals.vatAmount,
      totals.vatExemptSales,
      totals.total,
      pay.paid,
      pay.change,
      v.str(b, "notes", { optional: true, max: 500 }),
      localCreatedAt,
      now,
      now,
    ),
  );
  if (rxReference) s.push(stmt(ctx.db, "UPDATE sales SET rx_reference = ? WHERE id = ?", rxReference, saleId));
  totals.lines.forEach((r, i) => {
    const l = lines[i];
    s.push(
      stmt(
        ctx.db,
        "INSERT INTO sale_items (id, tenant_id, sale_id, product_id, variant_id, name, quantity, unit_price, unit_cost, modifiers, gross, discount, net, staff_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
        l.itemId,
        a.tenantId,
        saleId,
        l.productId,
        l.variantId,
        l.name,
        l.quantity,
        l.unitPrice,
        l.unitCost,
        JSON.stringify(l.modifiers),
        r.gross,
        r.gross - r.net,
        r.net,
        l.staffId,
      ),
    );
  });
  for (const p of pay.applied) {
    s.push(stmt(ctx.db, "INSERT INTO sale_payments (id, tenant_id, sale_id, method, amount, tendered, reference, card_last4, created_at) VALUES (?,?,?,?,?,?,?,?,?)", uuid(), a.tenantId, saleId, p.method, p.amount, p.tendered, p.reference, p.cardLast4, now));
  }
  if (totals.lineDiscounts) s.push(stmt(ctx.db, "INSERT INTO sale_discounts (id, tenant_id, sale_id, kind, amount) VALUES (?,?,?, 'line', ?)", uuid(), a.tenantId, saleId, totals.lineDiscounts));
  if (totals.orderDiscount) s.push(stmt(ctx.db, "INSERT INTO sale_discounts (id, tenant_id, sale_id, kind, amount, reason) VALUES (?,?,?, 'order', ?, ?)", uuid(), a.tenantId, saleId, totals.orderDiscount, orderDiscount?.reason));
  for (const c of scPwd) {
    s.push(stmt(ctx.db, "INSERT INTO sale_discounts (id, tenant_id, sale_id, kind, amount, id_number, holder_name) VALUES (?,?,?,?,?,?,?)", uuid(), a.tenantId, saleId, c.type === "SC" ? "sc" : "pwd", totals.scPwdDiscount, c.idNumber, c.name));
  }

  const cashIn = pay.applied.filter((p) => p.method === "cash").reduce((x, p) => x + p.amount, 0);
  if (shiftId && cashIn > 0) {
    s.push(stmt(ctx.db, "INSERT INTO cash_movements (id, tenant_id, shift_id, type, amount, reference_id, user_id, created_at) VALUES (?,?,?, 'cash_sale', ?,?,?,?)", uuid(), a.tenantId, shiftId, cashIn, saleId, a.userId, localCreatedAt));
  }
  // Utang: the unpaid part goes to the customer's palista. Limits are checked at the counter, not here,
  // so a sale made offline is never lost; the owner sees anyone over their limit on the Palista page.
  const onCredit = pay.applied.filter((p) => p.method === "credit").reduce((x, p) => x + p.amount, 0);
  if (onCredit > 0) {
    if (!customerId) throw new HttpError(400, "credit_needs_customer", "a palista sale needs a customer");
    s.push(stmt(ctx.db, "INSERT INTO customer_ledger (id, tenant_id, customer_id, branch_id, kind, amount, sale_id, method, note, recorded_by, created_at) VALUES (?,?,?,?, 'charge', ?, ?, NULL, ?, ?, ?)", uuid(), a.tenantId, customerId, branchId, onCredit, saleId, `Sale ${docNumber}`, a.userId, localCreatedAt));
    s.push(stmt(ctx.db, "UPDATE customers SET credit_balance = credit_balance + ?, updated_at = ? WHERE id = ? AND tenant_id = ?", onCredit, now, customerId, a.tenantId));
  }
  // Deposit taken at drop-off (job orders), counted as already paid.
  const fromDeposit = pay.applied.filter((p) => p.method === "deposit").reduce((x, p) => x + p.amount, 0);
  s.push(...(await depositPaymentStmts(ctx, a.tenantId, b.depositFrom as { type?: string; id?: string } | undefined, fromDeposit, saleId)));
  if (customerId) {
    // Suki points, when the owner turned them on in Settings.
    const rule = await first<{ loyalty_pesos_per_point: number }>(ctx.db, "SELECT loyalty_pesos_per_point FROM businesses WHERE tenant_id = ?", a.tenantId);
    const points = loyaltyPointsEarned(totals.total, rule?.loyalty_pesos_per_point);
    s.push(stmt(ctx.db, "INSERT INTO customer_transactions (id, tenant_id, customer_id, sale_id, points_delta, amount, note, created_at) VALUES (?,?,?,?,?,?,?,?)", uuid(), a.tenantId, customerId, saleId, points, totals.total, points ? `Sale ${docNumber}` : null, now));
    if (points) s.push(stmt(ctx.db, "UPDATE customers SET loyalty_points = loyalty_points + ?, updated_at = ? WHERE id = ? AND tenant_id = ?", points, now, customerId, a.tenantId));
  }

  // Inventory: recipes and ingredient-linked modifiers deduct ingredients.
  const recipes = await all<{ product_id: string; ingredient_id: string; quantity: number }>(
    ctx.db,
    `SELECT product_id, ingredient_id, quantity FROM product_recipes WHERE tenant_id = ? AND product_id IN (${productIds.map(() => "?").join(",")})`,
    a.tenantId,
    ...productIds,
  );
  const tracked = new Set((await all<{ id: string }>(ctx.db, "SELECT id FROM products WHERE tenant_id = ? AND track_stock = 1", a.tenantId)).map((x) => x.id));
  const sold = lines.map((l) => ({
    productId: l.productId,
    quantity: l.quantity,
    recipe: recipes.filter((r) => r.product_id === l.productId).map((r) => ({ ingredientId: r.ingredient_id, quantity: r.quantity })),
  }));
  const modIds = lines.flatMap((l) => l.modifiers.map((m) => m.modifierId as string).filter(Boolean));
  const modIngredients = modIds.length
    ? await all<{ id: string; ingredient_id: string; ingredient_qty: number }>(ctx.db, `SELECT id, ingredient_id, ingredient_qty FROM product_modifiers WHERE tenant_id = ? AND ingredient_id IS NOT NULL AND id IN (${modIds.map(() => "?").join(",")})`, a.tenantId, ...modIds)
    : [];
  for (const l of lines) {
    for (const m of l.modifiers) {
      const mi = modIngredients.find((x) => x.id === m.modifierId);
      if (mi) sold.push({ productId: mi.ingredient_id, quantity: mi.ingredient_qty * l.quantity, recipe: [] });
    }
  }
  const movements = (await allocateBatches(ctx, a.tenantId, branchId, saleMovements(sold, branchId, saleId).filter((m) => tracked.has(m.productId)), localCreatedAt.slice(0, 10)))
    .map((m, i) => ({ ...m, dedupeKey: `sale:${saleId}:${i}`, createdAt: localCreatedAt }));
  s.push(...ledgerStatements(ctx, a.tenantId, movements, { userId: a.userId, deviceId }));
  s.push(sequenceStmt(ctx, a.tenantId, deviceId, "SI", docNumber));
  s.push(await journalStmt(ctx, a.tenantId, deviceId, "SI", docNumber, { saleId, docNumber, totals, payments: pay.applied, localCreatedAt }));

  try {
    await ctx.db.batch(s);
  } catch (e) {
    if (isUniqueViolation(e)) {
      const again = await first<{ id: string; doc_number: string; total: number; change_due: number }>(ctx.db, "SELECT id, doc_number, total, change_due FROM sales WHERE tenant_id = ? AND idempotency_key = ?", a.tenantId, idempotencyKey);
      if (again) return { saleId: again.id, docNumber: again.doc_number, total: again.total, change: again.change_due, duplicate: true };
      throw conflict("document number already used by another sale");
    }
    throw e;
  }
  return { saleId, docNumber, total: totals.total, change: pay.change, duplicate: false };
}

export async function recordShiftOpen(ctx: Ctx, a: TenantAuth, b: Obj) {
  if (!a.permissions.has("shifts.operate")) throw forbidden("missing permission shifts.operate");
  const id = v.str(b, "id", { optional: true }) ?? uuid();
  if (await first(ctx.db, "SELECT id FROM cashier_shifts WHERE id = ? AND tenant_id = ?", id, a.tenantId)) return { id, duplicate: true };
  const branchId = v.str(b, "branchId");
  await assertBranch(ctx, a, branchId);
  const opening = v.int(b, "openingCash", { min: 0 });
  const openedAt = v.str(b, "openedAt", { optional: true }) ?? nowIso();
  const cashierId = v.str(b, "cashierId", { optional: true }) ?? a.userId;
  await ctx.db.batch([
    stmt(ctx.db, "INSERT INTO cashier_shifts (id, tenant_id, branch_id, device_id, cashier_id, status, opening_cash, opened_at, synced_at) VALUES (?,?,?,?,?, 'open', ?,?,?)", id, a.tenantId, branchId, v.str(b, "deviceId"), cashierId, opening, openedAt, nowIso()),
    stmt(ctx.db, "INSERT INTO cash_movements (id, tenant_id, shift_id, type, amount, user_id, created_at) VALUES (?,?,?, 'opening', ?,?,?)", uuid(), a.tenantId, id, opening, cashierId, openedAt),
    auditStmt(ctx, "shift.opened", { type: "shift", id, after: { opening } }),
  ]);
  return { id, duplicate: false };
}

export async function recordCashMovement(ctx: Ctx, a: TenantAuth, shiftId: string, b: Obj) {
  const shift = await first<{ status: string; branch_id: string }>(ctx.db, "SELECT status, branch_id FROM cashier_shifts WHERE id = ? AND tenant_id = ?", shiftId, a.tenantId);
  if (!shift) throw new HttpError(409, "shift_not_synced", "shift not found");
  if (!canAccessBranch(a, shift.branch_id)) throw forbidden();
  const id = v.str(b, "id", { optional: true }) ?? uuid();
  try {
    await ctx.db.batch([
      stmt(
        ctx.db,
        "INSERT INTO cash_movements (id, tenant_id, shift_id, type, amount, reason, user_id, created_at) VALUES (?,?,?,?,?,?,?,?)",
        id,
        a.tenantId,
        shiftId,
        v.oneOf(b, "type", ["cash_in", "cash_out", "payout"] as const),
        v.int(b, "amount", { min: 1 }),
        v.str(b, "reason", { max: 300 }),
        a.userId,
        v.str(b, "createdAt", { optional: true }) ?? nowIso(),
      ),
      auditStmt(ctx, "shift.cash_movement", { type: "shift", id: shiftId, after: b }),
    ]);
  } catch (e) {
    if (isUniqueViolation(e)) return { id, duplicate: true };
    throw e;
  }
  return { id, duplicate: false };
}

export async function recordShiftClose(ctx: Ctx, a: TenantAuth, shiftId: string, b: Obj) {
  const shift = await first<{ status: string; branch_id: string; cashier_id: string }>(ctx.db, "SELECT status, branch_id, cashier_id FROM cashier_shifts WHERE id = ? AND tenant_id = ?", shiftId, a.tenantId);
  if (!shift) throw new HttpError(409, "shift_not_synced", "shift not found");
  if (!canAccessBranch(a, shift.branch_id)) throw forbidden();
  if (shift.status !== "open") return { duplicate: true, ...(await first(ctx.db, "SELECT expected_cash, actual_cash, discrepancy FROM cashier_shifts WHERE id = ?", shiftId)) };
  const movements = await all<CashMovement>(ctx.db, "SELECT type, amount FROM cash_movements WHERE shift_id = ? AND tenant_id = ?", shiftId, a.tenantId);
  const summary = summarizeShift(movements, v.int(b, "actualCash", { min: 0 }));
  await ctx.db.batch([
    stmt(ctx.db, "UPDATE cashier_shifts SET status = 'closed', expected_cash = ?, actual_cash = ?, discrepancy = ?, closing_note = ?, closed_at = ? WHERE id = ? AND status = 'open'", summary.expected, summary.actual, summary.discrepancy, v.str(b, "note", { optional: true }), v.str(b, "closedAt", { optional: true }) ?? nowIso(), shiftId),
    auditStmt(ctx, "shift.closed", { type: "shift", id: shiftId, after: summary }),
  ]);
  return { duplicate: false, ...summary };
}

export function registerSalesRoutes(r: Router<Ctx>) {
  /** Next document number for web POS terminals that cannot keep a local counter. */
  r.post("/api/v1/pos/doc-number", async (req, ctx) => {
    const a = requireTenant(ctx, "pos.sell");
    const b = await readJson(req);
    const deviceId = v.str(b, "deviceId");
    const docType = v.oneOf(b, "docType", ["SI", "RF", "VD"] as const);
    const dev = await first<{ terminal_code: string }>(ctx.db, "SELECT terminal_code FROM registered_devices WHERE id = ? AND tenant_id = ? AND status = 'active'", deviceId, a.tenantId);
    if (!dev) throw notFound("device");
    const row = await first<{ last_value: number }>(
      ctx.db,
      `INSERT INTO receipt_sequences (tenant_id, device_id, doc_type, last_value) VALUES (?,?,?,1)
       ON CONFLICT (tenant_id, device_id, doc_type) DO UPDATE SET last_value = last_value + 1 RETURNING last_value`,
      a.tenantId,
      deviceId,
      docType,
    );
    return json({ docNumber: `${docType}-${dev.terminal_code}-${String(row!.last_value).padStart(8, "0")}` });
  });

  r.post("/api/v1/sales", async (req, ctx) => {
    const a = requireTenant(ctx);
    const result = await recordSale(ctx, a, await readJson(req));
    return json(result, result.duplicate ? 200 : 201);
  });

  r.get("/api/v1/sales", async (req, ctx) => {
    const a = requireTenant(ctx);
    const u = new URL(req.url).searchParams;
    let scope: { sql: string; params: unknown[] };
    if (a.permissions.has("sales.view.all")) scope = { sql: "1=1", params: [] };
    else if (a.permissions.has("sales.view.branch")) scope = branchFilter(a);
    else if (a.permissions.has("sales.view.own")) scope = { sql: "cashier_id = ?", params: [a.userId] };
    else throw forbidden();
    const rows = await all(
      ctx.db,
      `SELECT id, branch_id, device_id, cashier_id, doc_number, channel, status, total, paid, change_due, local_created_at FROM sales
        WHERE tenant_id = ? AND ${scope.sql}
          AND (? IS NULL OR branch_id = ?) AND (? IS NULL OR local_created_at >= ?) AND (? IS NULL OR local_created_at < ?)
        ORDER BY local_created_at DESC LIMIT ? OFFSET ?`,
      a.tenantId,
      ...scope.params,
      u.get("branchId"),
      u.get("branchId"),
      u.get("from"),
      u.get("from"),
      u.get("to"),
      u.get("to"),
      Math.min(Number(u.get("limit") ?? 50), 500),
      Number(u.get("offset") ?? 0),
    );
    return json(rows);
  });

  r.get("/api/v1/sales/:id", async (_req, ctx, p) => {
    const a = requireTenant(ctx);
    const sale = await first<{ branch_id: string; cashier_id: string }>(ctx.db, "SELECT * FROM sales WHERE id = ? AND tenant_id = ?", p.id, a.tenantId);
    if (!sale) throw notFound("sale");
    const allowed = a.permissions.has("sales.view.all") || (a.permissions.has("sales.view.branch") && canAccessBranch(a, sale.branch_id)) || sale.cashier_id === a.userId;
    if (!allowed) throw notFound("sale");
    return json({
      ...sale,
      items: await all(ctx.db, "SELECT * FROM sale_items WHERE sale_id = ?", p.id),
      payments: await all(ctx.db, "SELECT method, amount, tendered, reference, card_last4, verification FROM sale_payments WHERE sale_id = ?", p.id),
      discounts: await all(ctx.db, "SELECT kind, amount, reason, id_number, holder_name FROM sale_discounts WHERE sale_id = ?", p.id),
      refunds: await all(ctx.db, "SELECT id, doc_number, amount, method, reason, items, created_at FROM sale_refunds WHERE sale_id = ?", p.id),
      void: await first(ctx.db, "SELECT reason, approved_by, created_at FROM sale_voids WHERE sale_id = ?", p.id),
    });
  });

  r.post("/api/v1/sales/:id/refunds", async (req, ctx, p) => {
    const a = requireTenant(ctx, "refunds.request");
    const b = await readJson(req);
    const key = v.str(b, "idempotencyKey", { max: 100 });
    const existing = await first(ctx.db, "SELECT id, doc_number, amount FROM sale_refunds WHERE tenant_id = ? AND idempotency_key = ?", a.tenantId, key);
    if (existing) return json({ ...existing, duplicate: true });

    const sale = await first<{ branch_id: string; device_id: string; status: string; shift_id: string | null }>(ctx.db, "SELECT branch_id, device_id, status, shift_id FROM sales WHERE id = ? AND tenant_id = ?", p.id, a.tenantId);
    if (!sale) throw notFound("sale");
    await assertBranch(ctx, a, sale.branch_id);
    if (sale.status === "voided" || sale.status === "refunded") throw conflict(`sale is already ${sale.status}`);
    const approver = await verifyApprover(ctx, a, "refunds.approve", b);
    const reason = v.str(b, "reason", { max: 300 });
    const method = v.oneOf(b, "method", ["cash", "gcash", "maya", "debit_card", "credit_card", "bank_transfer", "other"] as const);
    const returnToStock = v.bool(b, "returnToStock", true);
    const items = await all<{ id: string; product_id: string; quantity: number; refunded_qty: number; net: number }>(ctx.db, "SELECT id, product_id, quantity, refunded_qty, net FROM sale_items WHERE sale_id = ?", p.id);

    const refundId = uuid();
    let amount = 0;
    const updates: D1PreparedStatement[] = [];
    const movements = [];
    const lines = [];
    for (const [i, it] of v.arr(b, "items").entries()) {
      const item = items.find((x) => x.id === it.saleItemId);
      if (!item) throw notFound(`sale item ${String(it.saleItemId)}`);
      const qty = v.num(it, "quantity", { positive: true });
      if (item.refunded_qty + qty > item.quantity + 1e-9) throw badRequest(`cannot refund more than was sold for item ${item.id}`);
      const remainingQty = item.quantity - item.refunded_qty;
      const remainingNet = item.net - Math.round((item.net * item.refunded_qty) / item.quantity);
      const lineAmount = Math.abs(qty - remainingQty) < 1e-9 ? remainingNet : Math.round((item.net * qty) / item.quantity);
      amount += lineAmount;
      item.refunded_qty += qty;
      lines.push({ saleItemId: item.id, quantity: qty, amount: lineAmount });
      updates.push(stmt(ctx.db, "UPDATE sale_items SET refunded_qty = ? WHERE id = ?", item.refunded_qty, item.id));
      if (returnToStock) movements.push({ productId: item.product_id, branchId: sale.branch_id, quantity: qty, type: "refund_return" as const, referenceType: "refund", referenceId: refundId, dedupeKey: `refund:${refundId}:${i}` });
    }
    const fully = items.every((x) => x.refunded_qty >= x.quantity - 1e-9);
    const docNumber = v.str(b, "docNumber", { optional: true }) ?? `RF-${refundId.slice(0, 8).toUpperCase()}`;
    const shiftId = v.str(b, "shiftId", { optional: true }) ?? sale.shift_id;
    const s = [
      stmt(ctx.db, "INSERT INTO sale_refunds (id, tenant_id, sale_id, idempotency_key, doc_number, items, amount, method, reason, return_to_stock, requested_by, approved_by, shift_id, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)", refundId, a.tenantId, p.id, key, docNumber, JSON.stringify(lines), amount, method, reason, returnToStock, a.userId, approver, shiftId, nowIso()),
      ...updates,
      stmt(ctx.db, "UPDATE sales SET status = ? WHERE id = ?", fully ? "refunded" : "partially_refunded", p.id),
      ...ledgerStatements(ctx, a.tenantId, movements, { userId: a.userId }),
      await journalStmt(ctx, a.tenantId, sale.device_id, "RF", docNumber, { refundId, saleId: p.id, amount, lines, reason }),
      auditStmt(ctx, "sale.refunded", { type: "sale", id: p.id, after: { refundId, amount, reason, approver } }),
    ];
    if (method === "cash" && shiftId) {
      const open = await first(ctx.db, "SELECT id FROM cashier_shifts WHERE id = ? AND status = 'open'", shiftId);
      if (open) s.push(stmt(ctx.db, "INSERT INTO cash_movements (id, tenant_id, shift_id, type, amount, reference_id, user_id, created_at) VALUES (?,?,?, 'cash_refund', ?,?,?,?)", uuid(), a.tenantId, shiftId, amount, refundId, a.userId, nowIso()));
    }
    await ctx.db.batch(s);
    return json({ id: refundId, docNumber, amount, saleStatus: fully ? "refunded" : "partially_refunded" }, 201);
  });

  /** Voids cancel a sale entirely. The sale row stays; stock and cash are reversed with new rows. */
  r.post("/api/v1/sales/:id/void", async (req, ctx, p) => {
    const a = requireTenant(ctx, "pos.sell");
    const b = await readJson(req);
    const sale = await first<{ branch_id: string; device_id: string; status: string; shift_id: string | null; doc_number: string }>(ctx.db, "SELECT branch_id, device_id, status, shift_id, doc_number FROM sales WHERE id = ? AND tenant_id = ?", p.id, a.tenantId);
    if (!sale) throw notFound("sale");
    await assertBranch(ctx, a, sale.branch_id);
    if (sale.status === "voided") return json({ ok: true, duplicate: true });
    if (sale.status !== "completed") throw conflict("a sale with refunds cannot be voided; refund the remaining items instead");
    const approver = await verifyApprover(ctx, a, "voids.approve", b);
    const reason = v.str(b, "reason", { max: 300 });
    const ledger = await all<{ product_id: string; quantity: number; batch_id: string | null }>(ctx.db, "SELECT product_id, quantity, batch_id FROM inventory_ledger WHERE tenant_id = ? AND reference_type = 'sale' AND reference_id = ?", a.tenantId, p.id);
    const cash = await first<{ amount: number }>(ctx.db, "SELECT COALESCE(SUM(amount),0) AS amount FROM cash_movements WHERE type = 'cash_sale' AND reference_id = ?", p.id);
    const s = [
      stmt(ctx.db, "INSERT INTO sale_voids (id, tenant_id, sale_id, reason, requested_by, approved_by, created_at) VALUES (?,?,?,?,?,?,?)", uuid(), a.tenantId, p.id, reason, a.userId, approver, nowIso()),
      stmt(ctx.db, "UPDATE sales SET status = 'voided' WHERE id = ? AND status = 'completed'", p.id),
      ...ledgerStatements(ctx, a.tenantId, ledger.map((l, i) => ({ productId: l.product_id, branchId: sale.branch_id, quantity: -l.quantity, type: "adjustment" as const, reason: `void ${sale.doc_number}`, referenceType: "void", referenceId: p.id, dedupeKey: `void:${p.id}:${i}`, batchId: l.batch_id ?? undefined })), { userId: a.userId }),
      await journalStmt(ctx, a.tenantId, sale.device_id, "VD", sale.doc_number, { saleId: p.id, reason, approver }),
      auditStmt(ctx, "sale.voided", { type: "sale", id: p.id, after: { reason, approver } }),
    ];
    if (sale.shift_id && cash && cash.amount > 0) {
      s.push(stmt(ctx.db, "INSERT INTO cash_movements (id, tenant_id, shift_id, type, amount, reason, reference_id, user_id, created_at) VALUES (?,?,?, 'cash_refund', ?, 'void', ?,?,?)", uuid(), a.tenantId, sale.shift_id, cash.amount, p.id, a.userId, nowIso()));
    }
    // A voided palista sale is no longer owed, and its suki points are taken back.
    const now = nowIso();
    const credit = await all<{ customer_id: string; amount: number }>(ctx.db, "SELECT customer_id, SUM(amount) AS amount FROM customer_ledger WHERE tenant_id = ? AND sale_id = ? AND kind = 'charge' GROUP BY customer_id", a.tenantId, p.id);
    for (const c of credit.filter((x) => x.amount > 0)) {
      s.push(
        stmt(ctx.db, "INSERT INTO customer_ledger (id, tenant_id, customer_id, branch_id, kind, amount, sale_id, note, recorded_by, created_at) VALUES (?,?,?,?, 'adjust', ?, ?, ?, ?, ?)", uuid(), a.tenantId, c.customer_id, sale.branch_id, -c.amount, p.id, `Void ${sale.doc_number}`, a.userId, now),
        stmt(ctx.db, "UPDATE customers SET credit_balance = credit_balance - ?, updated_at = ? WHERE id = ? AND tenant_id = ?", c.amount, now, c.customer_id, a.tenantId),
      );
    }
    const pts = await all<{ customer_id: string; points: number }>(ctx.db, "SELECT customer_id, SUM(points_delta) AS points FROM customer_transactions WHERE tenant_id = ? AND sale_id = ? GROUP BY customer_id", a.tenantId, p.id);
    for (const c of pts.filter((x) => x.points > 0)) {
      s.push(
        stmt(ctx.db, "INSERT INTO customer_transactions (id, tenant_id, customer_id, sale_id, points_delta, amount, note, created_at) VALUES (?,?,?,?,?,0,?,?)", uuid(), a.tenantId, c.customer_id, p.id, -c.points, `Void ${sale.doc_number}`, now),
        stmt(ctx.db, "UPDATE customers SET loyalty_points = MAX(0, loyalty_points - ?), updated_at = ? WHERE id = ? AND tenant_id = ?", c.points, now, c.customer_id, a.tenantId),
      );
    }
    await ctx.db.batch(s);
    return json({ ok: true });
  });

  r.post("/api/v1/receipts/:saleId/reprint", async (_req, ctx, p) => {
    const a = requireTenant(ctx, "receipts.reprint");
    const sale = await first<{ branch_id: string }>(ctx.db, "SELECT branch_id FROM sales WHERE id = ? AND tenant_id = ?", p.saleId, a.tenantId);
    if (!sale) throw notFound("sale");
    await assertBranch(ctx, a, sale.branch_id);
    const count = await first<{ n: number }>(ctx.db, "SELECT COUNT(*) AS n FROM receipt_reprints WHERE sale_id = ?", p.saleId);
    await ctx.db.batch([
      stmt(ctx.db, "INSERT INTO receipt_reprints (id, tenant_id, sale_id, user_id, created_at) VALUES (?,?,?,?,?)", uuid(), a.tenantId, p.saleId, a.userId, nowIso()),
      auditStmt(ctx, "receipt.reprinted", { type: "sale", id: p.saleId }),
    ]);
    // The client prints "REPRINT #n" on the copy.
    return json({ reprintNumber: count!.n + 1 });
  });

  // Held orders
  r.post("/api/v1/pos/held-orders", async (req, ctx) => {
    const a = requireTenant(ctx, "pos.hold");
    const b = await readJson(req);
    const branchId = v.str(b, "branchId");
    await assertBranch(ctx, a, branchId);
    const id = v.str(b, "id", { optional: true }) ?? uuid();
    await stmt(
      ctx.db,
      `INSERT INTO held_orders (id, tenant_id, branch_id, device_id, cashier_id, label, cart, status, table_id, guests, created_at, updated_at) VALUES (?,?,?,?,?,?,?, 'held', ?,?,?,?)
       ON CONFLICT (id) DO UPDATE SET cart = excluded.cart, label = excluded.label, table_id = excluded.table_id, guests = excluded.guests, updated_at = excluded.updated_at
       WHERE held_orders.tenant_id = excluded.tenant_id AND held_orders.status = 'held'`,
      id,
      a.tenantId,
      branchId,
      v.str(b, "deviceId"),
      a.userId,
      v.str(b, "label", { optional: true }),
      JSON.stringify(b.cart ?? {}),
      v.str(b, "tableId", { optional: true }),
      v.int(b, "guests", { optional: true, min: 1, max: 100 }),
      nowIso(),
      nowIso(),
    ).run();
    return json({ id }, 201);
  });
  r.get("/api/v1/pos/held-orders", async (req, ctx) => {
    const a = requireTenant(ctx, "pos.hold");
    const branchId = new URL(req.url).searchParams.get("branchId");
    if (!branchId) throw badRequest("branchId is required");
    await assertBranch(ctx, a, branchId);
    return json(await all(ctx.db, "SELECT * FROM held_orders WHERE tenant_id = ? AND branch_id = ? AND status = 'held' ORDER BY created_at", a.tenantId, branchId));
  });
  r.post("/api/v1/pos/held-orders/:id/:action", async (_req, ctx, p) => {
    const a = requireTenant(ctx, "pos.hold");
    if (p.action !== "resume" && p.action !== "cancel") throw notFound();
    const res = await stmt(ctx.db, "UPDATE held_orders SET status = ?, updated_at = ? WHERE id = ? AND tenant_id = ? AND status = 'held'", p.action === "resume" ? "resumed" : "cancelled", nowIso(), p.id, a.tenantId).run();
    if (!res.meta.changes) throw notFound("held order");
    return json({ ok: true });
  });

  // Shifts
  r.post("/api/v1/shifts", async (req, ctx) => json(await recordShiftOpen(ctx, requireTenant(ctx), await readJson(req)), 201));
  r.post("/api/v1/shifts/:id/cash", async (req, ctx, p) => json(await recordCashMovement(ctx, requireTenant(ctx, "shifts.operate"), p.id, await readJson(req)), 201));
  r.post("/api/v1/shifts/:id/close", async (req, ctx, p) => json(await recordShiftClose(ctx, requireTenant(ctx, "shifts.operate"), p.id, await readJson(req))));
  r.post("/api/v1/shifts/:id/approve", async (req, ctx, p) => {
    const a = requireTenant(ctx, "shifts.approve");
    const shift = await first<{ branch_id: string; status: string }>(ctx.db, "SELECT branch_id, status FROM cashier_shifts WHERE id = ? AND tenant_id = ?", p.id, a.tenantId);
    if (!shift) throw notFound("shift");
    await assertBranch(ctx, a, shift.branch_id);
    if (shift.status !== "closed") throw conflict("only closed shifts can be approved");
    const b = await readJson(req);
    await ctx.db.batch([
      stmt(ctx.db, "UPDATE cashier_shifts SET status = 'approved', approved_by = ?, approved_at = ? WHERE id = ?", a.userId, nowIso(), p.id),
      auditStmt(ctx, "shift.approved", { type: "shift", id: p.id, after: { note: b.note } }),
    ]);
    return json({ ok: true });
  });
  r.get("/api/v1/shifts", async (req, ctx) => {
    const a = requireTenant(ctx, "shifts.operate");
    const u = new URL(req.url).searchParams;
    const f = a.permissions.has("shifts.approve") ? branchFilter(a) : { sql: "cashier_id = ?", params: [a.userId] };
    return json(await all(ctx.db, `SELECT * FROM cashier_shifts WHERE tenant_id = ? AND ${f.sql} AND (? IS NULL OR status = ?) ORDER BY opened_at DESC LIMIT 200`, a.tenantId, ...f.params, u.get("status"), u.get("status")));
  });
  r.get("/api/v1/shifts/:id", async (_req, ctx, p) => {
    const a = requireTenant(ctx, "shifts.operate");
    const shift = await first<{ branch_id: string; cashier_id: string }>(ctx.db, "SELECT * FROM cashier_shifts WHERE id = ? AND tenant_id = ?", p.id, a.tenantId);
    if (!shift || !(canAccessBranch(a, shift.branch_id) && (a.permissions.has("shifts.approve") || shift.cashier_id === a.userId))) throw notFound("shift");
    const movements = await all<CashMovement & { reason: string; created_at: string }>(ctx.db, "SELECT type, amount, reason, created_at FROM cash_movements WHERE shift_id = ? ORDER BY created_at", p.id);
    return json({ ...shift, movements, summary: summarizeShift(movements) });
  });

  // Expenses
  r.post("/api/v1/expenses", async (req, ctx) => {
    const a = requireTenant(ctx, "expenses.manage");
    const b = await readJson(req);
    const branchId = v.str(b, "branchId");
    await assertBranch(ctx, a, branchId);
    const id = v.str(b, "id", { optional: true }) ?? uuid();
    const row = { category: v.str(b, "category", { max: 60 }), description: v.str(b, "description", { optional: true }), amount: v.int(b, "amount", { min: 1 }), expense_date: v.str(b, "expenseDate"), payment_method: v.str(b, "paymentMethod") };
    const inputVat = v.int(b, "inputVat", { optional: true, min: 0 }) ?? 0;
    if (inputVat > row.amount) throw badRequest("input VAT cannot be more than the amount");
    const supplierName = v.str(b, "supplierName", { optional: true, max: 120 }) ?? null;
    const supplierTin = v.str(b, "supplierTin", { optional: true, max: 20 }) ?? null;
    try {
      await ctx.db.batch([
        stmt(ctx.db, "INSERT INTO expenses (id, tenant_id, branch_id, category, description, amount, input_vat, supplier_name, supplier_tin, expense_date, payment_method, attachment_r2_key, recorded_by, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)", id, a.tenantId, branchId, row.category, row.description, row.amount, inputVat, supplierName, supplierTin, row.expense_date, row.payment_method, v.str(b, "attachmentKey", { optional: true }), a.userId, nowIso(), nowIso()),
        auditStmt(ctx, "expense.created", { type: "expense", id, after: row }),
      ]);
    } catch (e) {
      if (isUniqueViolation(e)) return json({ id, duplicate: true });
      throw e;
    }
    return json({ id }, 201);
  });
  r.get("/api/v1/expenses", async (req, ctx) => {
    const a = requireTenant(ctx, "expenses.manage");
    const u = new URL(req.url).searchParams;
    const f = branchFilter(a);
    return json(await all(ctx.db, `SELECT * FROM expenses WHERE tenant_id = ? AND ${f.sql} AND (? IS NULL OR branch_id = ?) AND voided_at IS NULL ORDER BY expense_date DESC LIMIT 500`, a.tenantId, ...f.params, u.get("branchId"), u.get("branchId")));
  });
  r.patch("/api/v1/expenses/:id", async (req, ctx, p) => {
    const a = requireTenant(ctx, "expenses.manage");
    const before = await first<{ branch_id: string }>(ctx.db, "SELECT * FROM expenses WHERE id = ? AND tenant_id = ?", p.id, a.tenantId);
    if (!before) throw notFound("expense");
    await assertBranch(ctx, a, before.branch_id);
    const b = await readJson(req);
    if (b.void === true) {
      await ctx.db.batch([stmt(ctx.db, "UPDATE expenses SET voided_at = ?, voided_by = ?, updated_at = ? WHERE id = ?", nowIso(), a.userId, nowIso(), p.id), auditStmt(ctx, "expense.voided", { type: "expense", id: p.id, before })]);
      return json({ ok: true });
    }
    const amount = v.int(b, "amount", { optional: true, min: 1 });
    const category = v.str(b, "category", { optional: true });
    const description = v.str(b, "description", { optional: true });
    await ctx.db.batch([
      stmt(ctx.db, "UPDATE expenses SET amount = COALESCE(?, amount), category = COALESCE(?, category), description = COALESCE(?, description), updated_at = ? WHERE id = ?", amount, category, description, nowIso(), p.id),
      auditStmt(ctx, "expense.updated", { type: "expense", id: p.id, before, after: { amount, category, description } }),
    ]);
    return json({ ok: true });
  });
}

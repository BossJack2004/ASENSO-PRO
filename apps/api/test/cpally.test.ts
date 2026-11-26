/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { makeEnv, client } from "./setup.ts";
import worker from "../src/index.ts";
import { buildSale } from "../src/accounting/cpally.ts";

const { env, d1 } = await makeEnv();
const call = client(env);
const GOOD = "cpk_live_test1234_abcdefghijklmnopqrstuvwxyz0123456789";

// A stand-in for api.cpally.ph that behaves like its documentation.
const calls: { url: string; body: any; headers: Record<string, string> }[] = [];
let nextStatus: number | null = null;
let n = 0;
env.OUTBOUND_FETCH = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input);
  const headers = Object.fromEntries(new Headers(init?.headers).entries());
  const body = init?.body ? JSON.parse(String(init.body)) : null;
  calls.push({ url, body, headers });
  const j = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", "x-request-id": `req-${calls.length}` } });
  if (headers.authorization !== `Bearer ${GOOD}`) return j({ error: { code: "unauthorized", message: "Invalid API key" } }, 401);
  if (nextStatus) {
    const s = nextStatus;
    nextStatus = null;
    return j({ error: { code: s === 422 ? "validation_failed" : "internal_error", message: s === 422 ? "Product SKU-X is inactive" : "oops", details: s === 422 ? [{ field: "lines[0].product", message: "inactive" }] : [] } }, s);
  }
  if (url.endsWith("/v1/sales")) {
    if (!body.date) return j({ error: { code: "validation_failed", message: "date is required" } }, 422);
    n++;
    return j({ id: `cp-${n}`, referenceNumber: `DS${n}`, invoiceNumber: `SI-00${n}`, reviewStatus: "approved", totals: { invoiceAmount: 224 } }, 201);
  }
  if (url.endsWith("/v1/sales/void")) return j({ id: body.id, voided: true }, 200);
  if (url.endsWith("/v1/credit-memos")) return j({ id: "cm-1", invoiceNumber: "CM-000001", totals: { invoiceAmount: -112 } }, 201);
  return j({ error: { code: "not_found" } }, 404);
}) as typeof fetch;

const reg = await call("POST", "/api/v1/auth/register", { email: "owner@cpally-shop.ph", password: "correct horse battery", businessName: "Jalibing", ownerName: "Jack", contactNumber: "09171234567", address: "Quezon City", businessType: "restaurant" });
assert.equal(reg.status, 201, JSON.stringify(reg.data));
const T = reg.data.accessToken as string;
const branchId = reg.data.branchId as string;
const dev = await call("POST", "/api/v1/devices", { branchId, name: "Counter", platform: "android", hardwareFingerprint: "cp-1" }, T);
const deviceId = dev.data.deviceId as string;
const terminal = dev.data.terminalCode as string;
const prod = await call("POST", "/api/v1/products", { name: "Chicken adobo", selling_price: 11200, sku: "ADOBO", unit: "plate" }, T);
const adobo = prod.data.id as string;
let seq = 0;
const sell = async (qty: number, extra: Record<string, unknown> = {}) => {
  const docNumber = `SI-${terminal}-${String(++seq).padStart(8, "0")}`;
  const r = await call("POST", "/api/v1/sales", { idempotencyKey: `k-${docNumber}`, branchId, deviceId, docNumber, channel: "takeout", localCreatedAt: new Date().toISOString(), lines: [{ lineId: "l1", productId: adobo, unitPrice: 11200, quantity: qty }], payments: [{ method: "cash", amount: 11200 * qty }], ...extra }, T);
  assert.equal(r.status, 201, JSON.stringify(r.data));
  return r.data.saleId as string;
};
const cron = () => worker.scheduled({ cron: "* * * * *" }, env);

test("a wrong key is refused with plain words, and nothing is saved", async () => {
  const r = await call("PUT", "/api/v1/accounting/cpally", { apiKey: "cpk_live_wrong123_zzzzzzzzzzzzzzzzzzzz" }, T);
  assert.equal(r.status, 422);
  assert.match(r.data.error.message, /did not accept/);
  const s = await call("GET", "/api/v1/accounting/cpally", undefined, T);
  assert.equal(s.data.connected, false);
  const bad = await call("PUT", "/api/v1/accounting/cpally", { apiKey: "hello" }, T);
  assert.match(bad.data.error.message, /cpk_live_/);
});

test("the right key connects; it is checked without recording a sale and never shown again", async () => {
  calls.length = 0;
  const r = await call("PUT", "/api/v1/accounting/cpally", { apiKey: GOOD }, T);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  // The check sends an empty sale, which CPAlly refuses for missing fields.
  assert.deepEqual(calls[0].body, {});
  assert.equal(n, 0);
  const s = await call("GET", "/api/v1/accounting/cpally", undefined, T);
  assert.equal(s.data.connected, true);
  assert.equal(s.data.keyHint, `…${GOOD.slice(-4)}`);
  assert.equal(JSON.stringify(s.data).includes(GOOD), false);
  const row = d1.db.prepare("SELECT key_ciphertext FROM accounting_links").get() as any;
  assert.equal(String(row.key_ciphertext).includes("cpk_"), false);
});

let first = "";
test("each sale goes to CPAlly once, with its items, VAT-inclusive prices and our receipt number", async () => {
  calls.length = 0;
  first = await sell(2);
  await cron();
  await cron();
  const sales = calls.filter((c) => c.url === "https://api.cpally.ph/v1/sales");
  assert.equal(sales.length, 1);
  const c = sales[0];
  assert.equal(c.headers["idempotency-key"], `ap-sale-${first}`);
  assert.equal(c.headers.authorization, `Bearer ${GOOD}`);
  assert.equal(c.body.paymentMethod, "Cash");
  assert.equal(c.body.vatInclusive, true);
  assert.equal(c.body.isVerified, undefined);
  assert.match(c.body.reference, /^SI-/);
  assert.match(c.body.date, /^\d{4}-\d{2}-\d{2}$/);
  assert.deepEqual(c.body.lines, [{ qty: "2", unitPrice: "112.00", product: { code: "ADOBO", name: "Chicken adobo", uom: "plate" }, description: "Chicken adobo" }]);
  const s = await call("GET", "/api/v1/accounting/cpally", undefined, T);
  assert.equal(s.data.counts.sent, 1);
  assert.equal(s.data.counts.waiting, 0);
  assert.equal(s.data.recent[0].external_number, "SI-001");
});

test("a senior's sale goes as VAT Exempt; Verified is sent only when the owner turns it on", async () => {
  await call("PUT", "/api/v1/accounting/cpally", { markVerified: true }, T);
  calls.length = 0;
  await sell(1, { scPwd: [{ type: "SC", idNumber: "SC-123", name: "Lola Nena" }], payments: [{ method: "cash", amount: 8000 }] });
  await call("POST", "/api/v1/accounting/cpally/run", {}, T);
  const c = calls.find((x) => x.url.endsWith("/v1/sales"))!;
  assert.equal(c.body.isVerified, true);
  assert.equal(c.body.lines.length, 1);
  assert.equal(c.body.lines[0].salesType, "VAT Exempt");
  assert.equal(c.body.lines[0].unitPrice, "112.00");
  assert.equal(c.body.lines[0].discount, "32.00");
  await call("PUT", "/api/v1/accounting/cpally", { markVerified: false }, T);
});

test("a refund becomes a credit memo against the CPAlly sale; a void voids it", async () => {
  calls.length = 0;
  const item = d1.db.prepare("SELECT id FROM sale_items WHERE sale_id = ?").get(first) as any;
  const rf = await call("POST", `/api/v1/sales/${first}/refunds`, { idempotencyKey: "cp-rf-1", reason: "spilled", method: "cash", items: [{ saleItemId: item.id, quantity: 1 }] }, T);
  assert.equal(rf.status, 201, JSON.stringify(rf.data));
  const second = await sell(1);
  await cron();
  const v = await call("POST", `/api/v1/sales/${second}/void`, { reason: "wrong order" }, T);
  assert.equal(v.status, 200, JSON.stringify(v.data));
  await cron();
  const memo = calls.find((x) => x.url.endsWith("/v1/credit-memos"))!;
  assert.deepEqual(memo.body.original, { id: "cp-1" });
  assert.deepEqual(memo.body.lines, [{ line: 1, qty: "1" }]);
  assert.equal(memo.headers["idempotency-key"].startsWith("ap-refund-"), true);
  const vd = calls.find((x) => x.url.endsWith("/v1/sales/void"))!;
  assert.match(vd.body.id, /^cp-/);
  assert.equal(vd.headers["idempotency-key"], `ap-void-${second}`);
});

test("CPAlly down: tried again later with the same key; a refused sale waits for a person and can be retried", async () => {
  nextStatus = 500;
  const s1 = await sell(1);
  await cron();
  let row = d1.db.prepare("SELECT status, next_attempt_at FROM accounting_exports WHERE ref_id = ?").get(s1) as any;
  assert.equal(row.status, "retry");
  d1.db.prepare("UPDATE accounting_exports SET next_attempt_at = NULL WHERE ref_id = ?").run(s1);
  await cron();
  row = d1.db.prepare("SELECT status, attempts FROM accounting_exports WHERE ref_id = ?").get(s1) as any;
  assert.equal(row.status, "sent");
  assert.equal(row.attempts, 2);

  nextStatus = 422;
  const s2 = await sell(1);
  await cron();
  const st = await call("GET", "/api/v1/accounting/cpally", undefined, T);
  assert.equal(st.data.counts.attention, 1);
  assert.match(st.data.problems[0].last_error, /inactive/);
  const retry = await call("POST", `/api/v1/accounting/cpally/exports/${st.data.problems[0].id}/retry`, {}, T);
  assert.equal(retry.data.sent, 1);
  row = d1.db.prepare("SELECT status FROM accounting_exports WHERE ref_id = ?").get(s2) as any;
  assert.equal(row.status, "sent");
});

test("a key revoked in CPAlly stops sending and tells the owner, without marking sales failed", async () => {
  const saved = env.OUTBOUND_FETCH!;
  env.OUTBOUND_FETCH = (async () => new Response(JSON.stringify({ error: { code: "unauthorized", message: "revoked" } }), { status: 401 })) as typeof fetch;
  const s = await sell(1);
  await cron();
  env.OUTBOUND_FETCH = saved;
  const st = await call("GET", "/api/v1/accounting/cpally", undefined, T);
  assert.equal(st.data.status, "error");
  assert.match(st.data.lastError, /did not accept/);
  assert.equal((d1.db.prepare("SELECT COUNT(*) AS n FROM accounting_exports WHERE ref_id = ?").get(s) as any).n, 0);
  // Send now works again once the key is fine.
  const run = await call("POST", "/api/v1/accounting/cpally/run", {}, T);
  assert.equal(run.data.sent, 1);
});

test("disconnecting forgets the key", async () => {
  const off = await call("DELETE", "/api/v1/accounting/cpally", undefined, T);
  assert.equal(off.status, 200);
  assert.equal((await call("GET", "/api/v1/accounting/cpally", undefined, T)).data.connected, false);
});

test("an order shared with a senior is split into a VAT Exempt and a vatable line", () => {
  // ₱112 x 2, one of two diners is a senior: ₱112 is VAT-free and 20% off (₱80), ₱112 stays vatable.
  const built = buildSale(
    { id: "s", doc_number: "SI-1", channel: "dine_in", status: "completed", sc_pwd_discount: 2000, sc_pwd_vat_removed: 1200, vat_exempt_sales: 8000, total: 19200, local_created_at: "2026-11-26T02:00:00.000Z" },
    [{ id: "i1", sale_id: "s", product_id: "p", name: "Sinigang", quantity: 2, gross: 22400, net: 19200, product_name: "Sinigang", sku: null, barcode: null, unit: "bowl", is_service: 0, vat_exempt: 0 }],
    [{ sale_id: "s", method: "cash", amount: 19200 }],
    { vatRegistered: true, markVerified: false },
  )!;
  const lines = built.body.lines as any[];
  assert.equal(lines.length, 2);
  assert.deepEqual(lines[0], { qty: "1", unitPrice: "112.00", discount: "32.00", product: { code: lines[0].product.code, name: "Sinigang", uom: "bowl" }, description: "Sinigang", salesType: "VAT Exempt" });
  assert.equal(lines[1].qty, "1");
  assert.equal(lines[1].salesType, undefined);
  assert.equal(lines[1].discount, undefined);
  assert.equal(built.body.date, "2026-11-26");
  assert.deepEqual(built.lineMap.i1, [{ line: 1, qty: 1 }, { line: 2, qty: 1 }]);
});

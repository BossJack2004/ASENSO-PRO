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

const { env, d1 } = await makeEnv();
const call = client(env);
const iso = () => new Date().toISOString();
const manilaToday = () => new Date(Date.now() + 8 * 3_600_000).toISOString().slice(0, 10);

const reg = await call("POST", "/api/v1/auth/register", { email: "owner@multi.ph", password: "multi-business-1", businessName: "Multi Test", ownerName: "Owner", contactNumber: "1", address: "Cebu", businessType: "restaurant" });
assert.equal(reg.status, 201, JSON.stringify(reg.data));
const T = reg.data.accessToken as string;
const branchId = reg.data.branchId as string;
// Room for staff and devices in these tests.
d1.db.exec(`UPDATE license_keys SET max_users = 20, max_terminals = 5 WHERE tenant_id = '${reg.data.tenantId}'`);
// One test business tries every industry module, as if Precodes switched them all on in the Business Builder.
d1.db.exec(`UPDATE businesses SET enabled_modules = '["tables","kitchen_tickets","appointments","batches","expiry","rooms"]' WHERE tenant_id = '${reg.data.tenantId}'`);
const dev = await call("POST", "/api/v1/devices", { branchId, name: "Counter", platform: "android", hardwareFingerprint: "multi-1" }, T);
const deviceId = dev.data.deviceId as string;
let seq = 0;
const doc = () => `SI-${dev.data.terminalCode}-${String(++seq).padStart(8, "0")}`;
const product = async (body: Record<string, unknown>) => (await call("POST", "/api/v1/products", body, T)).data.id as string;
const sell = (lines: unknown[], total: number, extra: Record<string, unknown> = {}) => {
  const d = doc();
  return call("POST", "/api/v1/sales", { idempotencyKey: `k-${d}`, branchId, deviceId, docNumber: d, channel: "dine_in", localCreatedAt: iso(), lines, clientTotal: total, payments: [{ method: "cash", amount: total }], ...extra }, T);
};

test("existing businesses get the new industry permissions through migration 0005", async () => {
  const me = await call("GET", "/api/v1/auth/me", undefined, T);
  for (const p of ["tables.manage", "tables.serve", "kitchen.view", "appointments.manage", "rooms.manage", "stays.manage"]) assert.ok(me.data.permissions.includes(p), p);
});

test("restaurant: tables, open order on a table, transfer, kitchen tickets with daily numbers", async () => {
  const t1 = (await call("POST", "/api/v1/tables", { branchId, label: "T1", seats: 4 }, T)).data.id;
  const t2 = (await call("POST", "/api/v1/tables", { branchId, label: "T2", seats: 2 }, T)).data.id;
  assert.equal((await call("POST", "/api/v1/tables", { branchId, label: "T1" }, T)).status, 409);

  const held = await call("POST", "/api/v1/pos/held-orders", { branchId, deviceId, label: "T1", tableId: t1, guests: 3, cart: { lines: [{ productId: "x", quantity: 2 }] } }, T);
  assert.equal(held.status, 201);
  let board = await call("GET", `/api/v1/tables/board?branchId=${branchId}`, undefined, T);
  assert.equal(board.data.find((t: any) => t.id === t1).order.guests, 3);
  assert.equal((await call("DELETE", `/api/v1/tables/${t1}`, undefined, T)).status, 409, "cannot remove a table with an open order");

  assert.equal((await call("POST", `/api/v1/tables/${t1}/transfer`, { toTableId: t2 }, T)).status, 200);
  board = await call("GET", `/api/v1/tables/board?branchId=${branchId}`, undefined, T);
  assert.equal(board.data.find((t: any) => t.id === t1).order, null);
  assert.ok(board.data.find((t: any) => t.id === t2).order);

  const k1 = await call("POST", "/api/v1/kitchen/tickets", { branchId, sourceType: "held_order", sourceId: held.data.id, tableLabel: "T2", items: [{ name: "Sinigang", quantity: 1, notes: "less sour" }] }, T);
  const k2 = await call("POST", "/api/v1/kitchen/tickets", { id: "fixed-ticket-id", branchId, sourceType: "sale", sourceId: "s", channel: "takeout", items: [{ name: "Burger", quantity: 2 }] }, T);
  assert.equal(k1.data.ticketNumber, 1);
  assert.equal(k2.data.ticketNumber, 2);
  const retry = await call("POST", "/api/v1/kitchen/tickets", { id: "fixed-ticket-id", branchId, sourceType: "sale", sourceId: "s", items: [{ name: "Burger", quantity: 2 }] }, T);
  assert.equal(retry.data.duplicate, true, "an offline retry does not make a second ticket");

  const queue = await call("GET", `/api/v1/kitchen/tickets?branchId=${branchId}`, undefined, T);
  assert.equal(queue.data.length, 2);
  assert.equal(queue.data[0].items[0].notes, "less sour");
  assert.equal((await call("POST", `/api/v1/kitchen/tickets/${k1.data.id}/status`, { status: "ready" }, T)).status, 200);
  assert.equal((await call("POST", `/api/v1/kitchen/tickets/${k1.data.id}/status`, { status: "preparing" }, T)).status, 409, "status does not go backwards");
  await call("POST", `/api/v1/kitchen/tickets/${k1.data.id}/status`, { status: "served" }, T);
  const after = await call("GET", `/api/v1/kitchen/tickets?branchId=${branchId}`, undefined, T);
  assert.equal(after.data.length, 1, "served tickets leave the kitchen screen");
});

test("kitchen tickets and tables sync from an offline tablet", async () => {
  const r = await call("POST", "/api/v1/sync/push", {
    deviceId,
    operations: [
      { idempotencyKey: "table:offline-t9", entity: "table", entityId: "offline-t9", createdAt: iso(), payload: { label: "T9", seats: 6 } },
      { idempotencyKey: "kt:offline-1", entity: "kitchen_ticket", entityId: "offline-kt-1", createdAt: iso(), payload: { sourceType: "sale", sourceId: "x", ticketNumber: 41, items: [{ name: "Halo-halo", quantity: 1 }] } },
      { idempotencyKey: "kts:offline-1:ready", entity: "kitchen_ticket_status", entityId: "offline-kt-1", createdAt: iso(), payload: { status: "ready" } },
    ],
  }, T);
  assert.deepEqual(r.data.results.map((x: any) => x.result), ["applied", "applied", "applied"], JSON.stringify(r.data));
  const pull = await call("GET", `/api/v1/sync/pull?since=0&branchId=${branchId}`, undefined, T);
  assert.ok(pull.data.tables.some((t: any) => t.label === "T9"));
});

test("salon: appointments without double-booking, staff on sale lines, commissions", async () => {
  const roles = await call("GET", "/api/v1/roles", undefined, T);
  const stylist = await call("POST", "/api/v1/users", { email: "ana@multi.ph", fullName: "Ana Stylist", password: "stylist-pass-1", roleId: roles.data.find((r: any) => r.system_role === "cashier").id, branchIds: [branchId] }, T);
  const haircut = await product({ name: "Haircut", selling_price: 30000, track_stock: false, is_service: true, duration_min: 45, commission_bps: 3000 });
  const day = manilaToday();
  const at = (hh: string) => new Date(`${day}T${hh}:00+08:00`).toISOString();
  const a1 = await call("POST", "/api/v1/appointments", { branchId, serviceId: haircut, staffId: stylist.data.id, customerName: "Liza", startAt: at("10:00") }, T);
  assert.equal(a1.status, 201, JSON.stringify(a1.data));
  assert.equal(a1.data.endAt, at("10:45"), "duration comes from the service");
  assert.equal((await call("POST", "/api/v1/appointments", { branchId, serviceId: haircut, staffId: stylist.data.id, customerName: "Mia", startAt: at("10:30") }, T)).status, 409, "overlapping booking refused");
  assert.equal((await call("POST", "/api/v1/appointments", { branchId, serviceId: haircut, staffId: stylist.data.id, customerName: "Mia", startAt: at("10:45") }, T)).status, 201, "back-to-back is fine");

  const list = await call("GET", `/api/v1/appointments?branchId=${branchId}&date=${day}`, undefined, T);
  assert.equal(list.data.length, 2);
  assert.equal(list.data[0].staff_name, "Ana Stylist");

  const sale = await sell([{ productId: haircut, unitPrice: 30000, quantity: 1, staffId: stylist.data.id }], 30000);
  assert.equal(sale.status, 201, JSON.stringify(sale.data));
  assert.equal((await call("PATCH", `/api/v1/appointments/${a1.data.id}`, { status: "done", saleId: sale.data.saleId }, T)).status, 200);
  assert.equal((await call("PATCH", `/api/v1/appointments/${a1.data.id}`, { status: "booked" }, T)).status, 409, "finished appointments stay finished");
  const com = await call("GET", `/api/v1/reports/commissions?from=${day}&to=${day}`, undefined, T);
  assert.equal(com.data[0].full_name, "Ana Stylist");
  assert.equal(com.data[0].commission, 9000, "30% of ₱300");
  const bad = await sell([{ productId: haircut, unitPrice: 30000, quantity: 1, staffId: "not-a-user" }], 30000);
  assert.equal(bad.status, 400);
  seq--;
});

test("pharmacy: batches, first-expiry-first-out, expired batches skipped, Rx reference required, dispose", async () => {
  const amox = await product({ name: "Amoxicillin 500mg", selling_price: 1200, rx_required: true, classification: "Rx" });
  const para = await product({ name: "Paracetamol 500mg", selling_price: 300, classification: "OTC" });
  const yesterday = new Date(Date.now() + 8 * 3_600_000 - 86_400_000).toISOString().slice(0, 10);
  await call("POST", "/api/v1/inventory/batches", { branchId, productId: para, batchNo: "OLD", expiryDate: yesterday, quantity: 10 }, T);
  await call("POST", "/api/v1/inventory/batches", { branchId, productId: para, batchNo: "B-LATE", expiryDate: "2028-12-31", quantity: 10 }, T);
  await call("POST", "/api/v1/inventory/batches", { branchId, productId: para, batchNo: "B-SOON", expiryDate: "2027-01-31", quantity: 5 }, T);
  assert.equal((await call("POST", "/api/v1/inventory/batches", { branchId, productId: para, batchNo: "B-SOON", expiryDate: "2030-01-01", quantity: 1 }, T)).status, 409, "a batch keeps its expiry");

  const s = await sell([{ productId: para, unitPrice: 300, quantity: 7 }], 2100);
  assert.equal(s.status, 201, JSON.stringify(s.data));
  const batches = (await call("GET", `/api/v1/inventory/batches?branchId=${branchId}&productId=${para}`, undefined, T)).data;
  const rem = Object.fromEntries(batches.map((b: any) => [b.batch_no, b.remaining]));
  assert.deepEqual(rem, { OLD: 10, "B-SOON": 0, "B-LATE": 8 }, "soonest valid batch used first, expired batch untouched");

  const noRx = await sell([{ productId: amox, unitPrice: 1200, quantity: 1 }], 1200);
  assert.equal(noRx.status, 400);
  assert.match(noRx.data.error.message, /prescription/);
  seq--;
  const withRx = await sell([{ productId: amox, unitPrice: 1200, quantity: 1 }], 1200, { rxReference: "Dr. Reyes PRC 0123456, 2026-11-10" });
  assert.equal(withRx.status, 201);
  assert.equal((await call("GET", `/api/v1/sales/${withRx.data.saleId}`, undefined, T)).data.rx_reference, "Dr. Reyes PRC 0123456, 2026-11-10");

  const expiring = await call("GET", `/api/v1/inventory/batches?branchId=${branchId}&expiringWithinDays=1&withStock=1`, undefined, T);
  assert.deepEqual(expiring.data.map((b: any) => b.batch_no), ["OLD"]);
  const old = expiring.data[0];
  assert.equal((await call("POST", `/api/v1/inventory/batches/${old.id}/dispose`, { type: "expired" }, T)).data.disposed, 10);
  const inv = (await call("GET", `/api/v1/inventory?branchId=${branchId}`, undefined, T)).data.find((x: any) => x.id === para);
  assert.equal(inv.on_hand, 8);

  const v = await call("POST", `/api/v1/sales/${s.data.saleId}/void`, { reason: "test" }, T);
  assert.equal(v.status, 200);
  const back = Object.fromEntries((await call("GET", `/api/v1/inventory/batches?branchId=${branchId}&productId=${para}`, undefined, T)).data.map((b: any) => [b.batch_no, b.remaining]));
  assert.equal(back["B-SOON"], 5, "void returns stock to the same batch");
});

test("hotel: room, check-in, charges, folio priced in Manila nights, paid as a sale, checkout", async () => {
  const coke = await product({ name: "Coke in can (minibar)", selling_price: 6000 });
  await call("POST", "/api/v1/inventory/movements", { branchId, type: "stock_in", reason: "minibar", items: [{ productId: coke, quantity: 10 }] }, T);
  const room = await call("POST", "/api/v1/rooms", { branchId, number: "201", roomType: "Deluxe", rate: 250000 }, T);
  assert.equal(room.status, 201);
  assert.equal((await call("POST", "/api/v1/rooms", { branchId, number: "201", roomType: "x", rate: 1 }, T)).status, 409);

  const twoNightsAgo = new Date(Date.now() - 2 * 86_400_000).toISOString();
  const stay = await call("POST", "/api/v1/stays", { roomId: room.data.id, guestName: "Juan dela Cruz", guests: 2, checkInAt: twoNightsAgo, expectedCheckOut: iso() }, T);
  assert.equal(stay.status, 201, JSON.stringify(stay.data));
  assert.equal((await call("POST", "/api/v1/stays", { roomId: room.data.id, guestName: "Other", expectedCheckOut: new Date(Date.now() + 86_400_000).toISOString() }, T)).status, 409, "occupied room cannot be booked");

  const ch = await call("POST", `/api/v1/stays/${stay.data.id}/charges`, { productId: coke, quantity: 2 }, T);
  const wrong = await call("POST", `/api/v1/stays/${stay.data.id}/charges`, { productId: coke, quantity: 5 }, T);
  assert.equal((await call("DELETE", `/api/v1/stays/${stay.data.id}/charges/${wrong.data.id}`, undefined, T)).status, 200);
  assert.ok(ch.data.id);

  const folio = await call("GET", `/api/v1/stays/${stay.data.id}/folio`, undefined, T);
  assert.equal(folio.data.nights, 2);
  assert.equal(folio.data.lines.length, 2, "voided charge is not on the bill");
  const total = folio.data.lines.reduce((a: number, l: any) => a + l.unitPrice * l.quantity, 0);
  assert.equal(total, 2 * 250000 + 2 * 6000);
  assert.equal((await call("POST", `/api/v1/stays/${stay.data.id}/checkout`, { saleId: "nope" }, T)).status, 400, "cannot check out before paying");

  const sale = await sell(folio.data.lines, total);
  assert.equal(sale.status, 201, JSON.stringify(sale.data));
  assert.equal((await call("POST", `/api/v1/stays/${stay.data.id}/checkout`, { saleId: sale.data.saleId }, T)).status, 200);
  const board = await call("GET", `/api/v1/rooms/board?branchId=${branchId}`, undefined, T);
  assert.equal(board.data[0].status, "cleaning");
  assert.equal((await call("PATCH", `/api/v1/rooms/${room.data.id}`, { status: "available" }, T)).status, 200);
  const inv = (await call("GET", `/api/v1/inventory?branchId=${branchId}`, undefined, T)).data.find((x: any) => x.id === coke);
  assert.equal(inv.on_hand, 8, "minibar stock moves when the folio is paid");
});

test("a tablet closes a hotel stay and a salon booking through sync, after the sale", async () => {
  const room = await call("POST", "/api/v1/rooms", { branchId, number: "305", roomType: "Standard", rate: 150000 }, T);
  const stay = await call("POST", "/api/v1/stays", { roomId: room.data.id, guestName: "Offline Guest", expectedCheckOut: new Date(Date.now() + 86_400_000).toISOString() }, T);
  const folio = await call("GET", `/api/v1/stays/${stay.data.id}/folio`, undefined, T);
  const total = folio.data.lines.reduce((a: number, l: any) => a + l.unitPrice * l.quantity, 0);
  const d = doc();
  const svc = await product({ name: "Blow dry", selling_price: 20000, is_service: true, duration_min: 30, track_stock: false });
  const ap = await call("POST", "/api/v1/appointments", { branchId, serviceId: svc, customerName: "Walk-in", startAt: new Date(Date.now() + 3 * 3_600_000).toISOString() }, T);
  const r = await call("POST", "/api/v1/sync/push", {
    deviceId,
    operations: [
      { idempotencyKey: `sale:${d}`, entity: "sale", entityId: "offline-folio-sale", createdAt: iso(), payload: { id: "offline-folio-sale", branchId, deviceId, docNumber: d, channel: "other", localCreatedAt: iso(), lines: folio.data.lines, clientTotal: total, payments: [{ method: "cash", amount: total }] } },
      { idempotencyKey: `stay_checkout:${stay.data.id}`, entity: "stay_checkout", entityId: stay.data.id, createdAt: iso(), payload: { saleId: "offline-folio-sale" } },
      { idempotencyKey: `appointment:${ap.data.id}:done`, entity: "appointment_status", entityId: ap.data.id, createdAt: iso(), payload: { status: "done" } },
    ],
  }, T);
  assert.deepEqual(r.data.results.map((x: any) => x.result), ["applied", "applied", "applied"], JSON.stringify(r.data));
  const board = (await call("GET", `/api/v1/rooms/board?branchId=${branchId}`, undefined, T)).data.find((x: any) => x.id === room.data.id);
  assert.equal(board.stay_id, null);
  assert.equal((await call("GET", `/api/v1/appointments/${ap.data.id}`, undefined, T)).data.status, "done");
});

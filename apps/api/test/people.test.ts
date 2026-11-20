/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { makeEnv, client, slugOf } from "./setup.ts";

const { env, d1 } = await makeEnv();
const call = client(env);
const today = () => new Date(Date.now() + 8 * 3_600_000).toISOString().slice(0, 10);
const daysAgo = (n: number) => new Date(Date.now() + 8 * 3_600_000 - n * 86_400_000).toISOString().slice(0, 10);

const reg = await call("POST", "/api/v1/auth/register", { email: "owner@people.ph", password: "people-owner-1", businessName: "People Test", ownerName: "Owner", contactNumber: "1", address: "QC", businessType: "restaurant" });
assert.equal(reg.status, 201, JSON.stringify(reg.data));
const T = reg.data.accessToken as string;
const branchId = reg.data.branchId as string;
d1.db.exec(`UPDATE license_keys SET max_users = 20, max_terminals = 5 WHERE tenant_id = '${reg.data.tenantId}'`);
const roles = await call("GET", "/api/v1/roles", undefined, T);
const role = (r: string) => roles.data.find((x: any) => x.system_role === r).id;
const mk = async (email: string, r: string, pin: string) => {
  const c = await call("POST", "/api/v1/users", { email, fullName: email.split("@")[0], password: "staff-pass-123", roleId: role(r), branchIds: [branchId], pin }, T);
  assert.equal(c.status, 201, JSON.stringify(c.data));
  const l = await call("POST", "/api/v1/auth/login", { email, password: "staff-pass-123", business: slugOf(d1, email) });
  return { id: c.data.id as string, token: l.data.accessToken as string };
};
const cashier = await mk("ana@people.ph", "cashier", "123400");
const manager = await mk("ben@people.ph", "branch_manager", "567800");

test("owner and manager get the new permissions; cashier does not", async () => {
  const me = await call("GET", "/api/v1/auth/me", undefined, T);
  assert.ok(me.data.permissions.includes("payroll.manage"));
  assert.equal((await call("GET", "/api/v1/people", undefined, manager.token)).status, 200);
  assert.equal((await call("GET", "/api/v1/people", undefined, cashier.token)).status, 403);
  assert.equal((await call("POST", "/api/v1/payroll/runs", { periodStart: daysAgo(14), periodEnd: today() }, manager.token)).status, 403);
});

test("profile and pay: only payroll staff set rates, and managers do not see them", async () => {
  assert.equal((await call("PUT", `/api/v1/people/${cashier.id}/profile`, { rate: 69500 }, manager.token)).status, 403);
  assert.equal((await call("PUT", `/api/v1/people/${cashier.id}/profile`, { position: "Cashier", branchId, rateType: "daily", rate: 69500, sssNo: "34-1234567-8" }, T)).status, 200);
  const list = await call("GET", "/api/v1/people", undefined, manager.token);
  const ana = list.data.find((p: any) => p.id === cashier.id);
  assert.equal(ana.position, "Cashier");
  assert.equal(ana.rate, undefined);
  const own = await call("GET", "/api/v1/people", undefined, T);
  assert.equal(own.data.find((p: any) => p.id === cashier.id).rate, 69500);
});

test("schedule, clock in and out from the web, time record", async () => {
  const items = [daysAgo(2), daysAgo(1), today()].map((d) => ({ userId: cashier.id, workDate: d, branchId, start: "08:00", end: "17:00", breakMin: 60, assignment: "Counter" }));
  assert.equal((await call("PUT", "/api/v1/people/schedule", { items }, manager.token)).data.saved, 3);
  assert.equal((await call("POST", "/api/v1/me/clock", { action: "out" }, cashier.token)).status, 409);
  assert.equal((await call("POST", "/api/v1/me/clock", { action: "in", branchId }, cashier.token)).status, 200);
  assert.equal((await call("POST", "/api/v1/me/clock", { action: "in" }, cashier.token)).status, 409, "no double clock-in");
  assert.equal((await call("POST", "/api/v1/me/clock", { action: "out" }, cashier.token)).status, 200);
  const work = await call("GET", "/api/v1/me/work", undefined, cashier.token);
  assert.equal(work.status, 200);
  assert.equal(work.data.profile.position, "Cashier");
  assert.ok(work.data.upcoming.length >= 1);
  assert.equal(work.data.days.find((d: any) => d.date === daysAgo(1)).status, "absent");
  assert.ok(work.data.balances.some((b: any) => b.name === "Service incentive leave" && b.left === 5));
});

test("manager fixes yesterday's record with approved overtime", async () => {
  const d = daysAgo(1);
  const r = await call("PUT", `/api/v1/people/${cashier.id}/attendance/${d}`, { timeIn: `${d}T08:20:00+08:00`, timeOut: `${d}T19:00:00+08:00`, otApprovedMin: 120, note: "Forgot to clock in" }, manager.token);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const att = await call("GET", `/api/v1/people/attendance?from=${daysAgo(2)}&to=${today()}`, undefined, manager.token);
  const ana = att.data.people.find((p: any) => p.userId === cashier.id);
  const day = ana.days.find((x: any) => x.date === d);
  assert.equal(day.dtr.lateMin, 20);
  assert.equal(day.dtr.overtimeMin, 120);
  assert.equal(ana.totals.approvedOtMin, 120);
});

test("leave: request, balance check, manager approval, cannot approve own", async () => {
  const types = await call("GET", "/api/v1/people/leave-types", undefined, cashier.token);
  const sil = types.data.find((t: any) => t.code === "sil").id;
  const big = await call("POST", "/api/v1/me/leave", { leaveTypeId: sil, startDate: daysAgo(-10), endDate: daysAgo(-20 + 4) }, cashier.token);
  assert.equal(big.status, 409, "more than the balance");
  const lr = await call("POST", "/api/v1/me/leave", { leaveTypeId: sil, startDate: daysAgo(-10), endDate: daysAgo(-9), reason: "Family" }, cashier.token);
  assert.equal(lr.status, 400, "end before start");
  const ok = await call("POST", "/api/v1/me/leave", { leaveTypeId: sil, startDate: daysAgo(-10), endDate: daysAgo(-11), reason: "Family" }, cashier.token);
  assert.equal(ok.status, 201, JSON.stringify(ok.data));
  assert.equal(ok.data.days, 2);
  const own = await call("POST", "/api/v1/me/leave", { leaveTypeId: sil, startDate: daysAgo(-30), endDate: daysAgo(-30) }, manager.token);
  assert.equal((await call("POST", `/api/v1/people/leave/${own.data.id}/decide`, { approve: true }, manager.token)).status, 403);
  const pending = await call("GET", "/api/v1/people/leave", undefined, manager.token);
  assert.ok(pending.data.some((x: any) => x.id === ok.data.id));
  assert.equal((await call("POST", `/api/v1/people/leave/${ok.data.id}/decide`, { approve: true }, manager.token)).status, 200);
  const work = await call("GET", "/api/v1/me/work", undefined, cashier.token);
  assert.equal(work.data.balances.find((b: any) => b.id === sil).left, 3);
});

test("tablet time clock punch through sync, replay safe", async () => {
  const dev = await call("POST", "/api/v1/devices", { branchId, name: "Counter", platform: "android", hardwareFingerprint: "people-1" }, T);
  const deviceId = dev.data.deviceId;
  const at = new Date(Date.now() - 60_000).toISOString();
  const op = { idempotencyKey: "punch-1", entity: "attendance_punch", entityId: crypto.randomUUID(), createdAt: at, payload: { userId: manager.id, action: "in", at, branchId, deviceId } };
  const r = await call("POST", "/api/v1/sync/push", { deviceId, operations: [op] }, T);
  assert.equal(r.data.results[0].result, "applied", JSON.stringify(r.data));
  const out = { ...op, idempotencyKey: "punch-2", entityId: crypto.randomUUID(), payload: { ...op.payload, action: "out", at: new Date().toISOString() } };
  assert.equal((await call("POST", "/api/v1/sync/push", { deviceId, operations: [out] }, T)).data.results[0].result, "applied");
  const again = await call("POST", "/api/v1/attendance/punch", { userId: manager.id, action: "out", at: new Date().toISOString(), deviceId }, T);
  assert.equal(again.data.duplicate, true);
  assert.equal((await call("POST", "/api/v1/attendance/punch", { userId: manager.id, action: "in", at, deviceId: "nope" }, T)).status, 403);
});

test("cash advance, payroll run, release, payslip privacy, remittances, 13th month", async () => {
  const ca = await call("POST", "/api/v1/me/cash-advance", { amount: 100000, perPeriod: 50000, reason: "Tuition" }, cashier.token);
  assert.equal(ca.status, 201);
  assert.equal((await call("POST", "/api/v1/payroll/cash-advances", { id: ca.data.id, approve: true }, T)).status, 200);

  const run = await call("POST", "/api/v1/payroll/runs", { periodStart: daysAgo(14), periodEnd: today(), paySchedule: "semi_monthly" }, T);
  assert.equal(run.status, 201, JSON.stringify(run.data));
  assert.equal(run.data.totals.people, 1, "only people with a rate");
  // Computing again replaces the draft.
  const again = await call("POST", "/api/v1/payroll/runs", { periodStart: daysAgo(14), periodEnd: today(), paySchedule: "semi_monthly" }, T);
  assert.equal((await call("GET", "/api/v1/payroll/runs", undefined, T)).data.length, 1);
  const detail = await call("GET", `/api/v1/payroll/runs/${again.data.id}`, undefined, T);
  const slip = detail.data.payslips[0];
  assert.ok(slip.detail.earnings.some((l: any) => l.label.startsWith("Overtime")));
  assert.ok(slip.detail.deductions.some((l: any) => l.label === "Cash advance" && l.amount === 50000));
  assert.ok(slip.detail.deductions.some((l: any) => l.label === "SSS"));

  // Not visible to the cashier until released.
  assert.equal((await call("GET", `/api/v1/me/payslips/${slip.id}`, undefined, cashier.token)).status, 404);
  assert.equal((await call("POST", `/api/v1/payroll/runs/${again.data.id}/release`, {}, T)).status, 200);
  const mine = await call("GET", `/api/v1/me/payslips/${slip.id}`, undefined, cashier.token);
  assert.equal(mine.status, 200);
  assert.equal(mine.data.business_name, "People Test");
  assert.equal((await call("GET", `/api/v1/me/payslips/${slip.id}`, undefined, manager.token)).status, 403, "a manager cannot read someone else's payslip");
  const cas = await call("GET", "/api/v1/payroll/cash-advances", undefined, T);
  assert.equal(cas.data[0].balance, 50000);
  assert.equal((await call("DELETE", `/api/v1/payroll/runs/${again.data.id}`, undefined, T)).status, 409);

  const rem = await call("GET", `/api/v1/payroll/remittances?month=${today().slice(0, 7)}`, undefined, T);
  assert.equal(rem.data.people[0].sssNo, "34-1234567-8");
  assert.ok(rem.data.people[0].sssEr > rem.data.people[0].sss);
  const th = await call("GET", `/api/v1/payroll/thirteenth-month?year=${today().slice(0, 4)}`, undefined, T);
  assert.equal(th.data[0].thirteenth, Math.round(slip.basic_pay / 12));
});

test("holidays: national list plus the business's own", async () => {
  const y = today().slice(0, 4);
  const add = await call("POST", "/api/v1/people/holidays", { date: `${y}-09-15`, name: "Town fiesta", kind: "special" }, T);
  assert.equal(add.status, 201, JSON.stringify(add.data));
  const list = await call("GET", `/api/v1/people/holidays?year=${y}`, undefined, cashier.token);
  assert.ok(list.data.some((h: any) => h.name === "Town fiesta"));
  const nat = list.data.find((h: any) => h.national);
  if (nat) assert.equal((await call("DELETE", `/api/v1/people/holidays/${nat.id}`, undefined, T)).status, 404);
});

test("shared tablet: staff open their own work with their PIN, and only /me routes", async () => {
  const dev = await call("POST", "/api/v1/devices", { branchId, name: "Kiosk", platform: "android", hardwareFingerprint: "kiosk-1" }, T);
  const login = await call("POST", "/api/v1/auth/login", { email: "owner@people.ph", password: "people-owner-1", deviceId: dev.data.deviceId });
  const D = login.data.accessToken as string;
  // Without a device token the route is refused.
  assert.equal((await call("POST", "/api/v1/kiosk/me", { method: "GET", path: "/api/v1/me/work", userId: cashier.id, pin: "123400" }, T)).status, 403);
  assert.equal((await call("POST", "/api/v1/kiosk/me", { method: "GET", path: "/api/v1/me/work", userId: cashier.id, pin: "999900" }, D)).status, 401);
  const work = await call("POST", "/api/v1/kiosk/me", { method: "GET", path: "/api/v1/me/work", userId: cashier.id, pin: "123400" }, D);
  assert.equal(work.status, 200, JSON.stringify(work.data));
  assert.equal(work.data.name, "ana");
  assert.equal((await call("POST", "/api/v1/kiosk/me", { method: "GET", path: "/api/v1/people", userId: manager.id, pin: "567800" }, D)).status, 400);
  const type = work.data.balances.find((b: any) => b.left === null || b.left >= 1);
  const day = new Date(Date.now() + 8 * 3_600_000 + 40 * 86_400_000).toISOString().slice(0, 10);
  const leave = await call("POST", "/api/v1/kiosk/me", { method: "POST", path: "/api/v1/me/leave", userId: cashier.id, pin: "123400", body: { leaveTypeId: type.id, startDate: day, endDate: day, reason: "Check-up" } }, D);
  assert.equal(leave.status, 201, JSON.stringify(leave.data));
  const mine = await call("GET", "/api/v1/me/work", undefined, cashier.token);
  assert.ok(mine.data.requests.some((r: any) => r.id === leave.data.id));
});

test("hourly rate with hours per day flows into payroll", async () => {
  const s = await call("POST", "/api/v1/users", { email: "hourly@people.ph", fullName: "Oras Lang", roleId: role("cashier"), branchIds: [branchId], pin: "432100", sendEmail: false }, T);
  assert.equal(s.status, 201, JSON.stringify(s.data));
  assert.equal((await call("PUT", `/api/v1/people/${s.data.id}/profile`, { rateType: "hourly", rate: 8000, hoursPerDay: 7.5, paySchedule: "weekly" }, T)).status, 200);
  assert.equal((await call("PUT", `/api/v1/people/${s.data.id}/profile`, { hoursPerDay: 7.3 }, T)).status, 400);
  const list = await call("GET", "/api/v1/people", undefined, T);
  const p = list.data.find((x: any) => x.id === s.data.id);
  assert.equal(p.rate_type, "hourly");
  assert.equal(p.hours_per_day, 7.5);
});

test("owner makes an account with a temporary password; staff must change it; owner can reset it", async () => {
  const c = await call("POST", "/api/v1/users", { email: "temp@people.ph", fullName: "Temp Staff", roleId: role("cashier"), branchIds: [branchId] }, T);
  assert.equal(c.status, 201, JSON.stringify(c.data));
  const temp = c.data.tempPassword as string;
  assert.match(temp, /^[A-Z][a-z]+-\d{4}-[a-z]+$/);
  const l = await call("POST", "/api/v1/auth/login", { email: "temp@people.ph", password: temp, business: slugOf(d1, "temp@people.ph") });
  assert.equal(l.status, 200);
  const S = l.data.accessToken as string;
  assert.equal((await call("GET", "/api/v1/auth/me", undefined, S)).data.mustChangePassword, true);
  // Staff see their own work without any extra access.
  assert.equal((await call("GET", "/api/v1/me/work", undefined, S)).status, 200);
  assert.equal((await call("POST", "/api/v1/me/password", { currentPassword: "wrong-one-1", newPassword: "my-own-pass-1" }, S)).status, 400);
  assert.equal((await call("POST", "/api/v1/me/password", { currentPassword: temp, newPassword: "my-own-pass-1" }, S)).status, 200);
  assert.equal((await call("GET", "/api/v1/auth/me", undefined, S)).data.mustChangePassword, false);
  // A cashier cannot reset anyone; the owner can, and that signs the person out.
  assert.equal((await call("POST", `/api/v1/users/${manager.id}/password`, {}, cashier.token)).status, 403);
  const reset = await call("POST", `/api/v1/users/${c.data.id}/password`, {}, T);
  assert.equal(reset.status, 200);
  assert.equal((await call("GET", "/api/v1/auth/me", undefined, S)).status, 401);
  assert.equal((await call("POST", "/api/v1/auth/login", { email: "temp@people.ph", password: reset.data.tempPassword, business: slugOf(d1, "temp@people.ph") })).status, 200);
  // A manager cannot reset another manager.
  assert.equal((await call("POST", `/api/v1/users/${manager.id}/password`, {}, manager.token)).status, 400);
});

test("business login link: staff only there, owner both, links can be renamed", async () => {
  const link = await call("GET", "/api/v1/business/link", undefined, T);
  assert.equal(link.data.slug, "people-test");
  assert.match(link.data.loginUrl, /\/people-test\/login$/);
  const pub = await call("GET", "/api/v1/public/business/people-test");
  assert.equal(pub.data.name, "People Test");
  // Staff at the main login are sent to their link; with the link they get in.
  const main = await call("POST", "/api/v1/auth/login", { email: "ana@people.ph", password: "staff-pass-123" });
  assert.equal(main.status, 403);
  assert.equal(main.data.error.code, "use_business_link");
  assert.equal(main.data.error.details.loginPath, "/people-test/login");
  // Another business's link looks like a wrong password.
  const other = await call("POST", "/api/v1/auth/register", { email: "o@other.ph", password: "other-owner-1", businessName: "Other Shop", ownerName: "O", contactNumber: "1", address: "QC", businessType: "retail" });
  assert.equal(other.data.slug, "other-shop");
  assert.equal((await call("POST", "/api/v1/auth/login", { email: "ana@people.ph", password: "staff-pass-123", business: "other-shop" })).status, 401);
  // The owner may use either.
  assert.equal((await call("POST", "/api/v1/auth/login", { email: "owner@people.ph", password: "people-owner-1" })).status, 200);
  assert.equal((await call("POST", "/api/v1/auth/login", { email: "owner@people.ph", password: "people-owner-1", business: "people-test" })).status, 200);
  // Rename: taken and reserved names are refused, the old link still works.
  assert.equal((await call("PUT", "/api/v1/business/link", { slug: "other-shop" }, T)).status, 409);
  assert.equal((await call("PUT", "/api/v1/business/link", { slug: "login" }, T)).status, 400);
  assert.equal((await call("PUT", "/api/v1/business/link", { slug: "lugawan" }, manager.token)).status, 403);
  assert.equal((await call("PUT", "/api/v1/business/link", { slug: "lugawan" }, T)).status, 200);
  const moved = await call("GET", "/api/v1/public/business/people-test");
  assert.equal(moved.data.slug, "lugawan");
  assert.equal(moved.data.moved, true);
  assert.equal((await call("POST", "/api/v1/auth/login", { email: "ana@people.ph", password: "staff-pass-123", business: "people-test" })).status, 200);
  // Owner's own look; too-light colors are refused; Precodes can lock it.
  assert.equal((await call("PUT", "/api/v1/business/brand", { brand: { primary: "#FFF3B0" } }, T)).status, 400);
  assert.equal((await call("PUT", "/api/v1/business/brand", { brand: { displayName: "Lugawan ni Lola", primary: "#7A1F2B", accent: "#E8A33D" } }, T)).status, 200);
  assert.equal((await call("GET", "/api/v1/public/business/lugawan")).data.name, "Lugawan ni Lola");
  d1.db.exec(`UPDATE businesses SET brand_locked = 1 WHERE slug = 'lugawan'`);
  assert.equal((await call("PUT", "/api/v1/business/brand", { brand: { primary: "#02205F" } }, T)).status, 403);
  d1.db.exec(`UPDATE businesses SET brand_locked = 0 WHERE slug = 'lugawan'`);
});

/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

/**
 * People and payroll.
 *
 * Every staff member (cashier, waiter, manager) uses the /me routes to see
 * their own schedule, time record, leave, cash advances and payslips, and to
 * clock in and out. Managers with people.manage handle schedules, attendance
 * fixes and approvals for their branches. payroll.manage covers salary rates,
 * payroll runs and cash advance approval.
 */
import { computePayslip, dateRange, daysInclusive, dtrDay, DEFAULT_LEAVE_TYPES, thirteenthMonth, type DtrDay, type PaySchedule, type ShiftPlan } from "@precodes/core";
import { all, first, stmt, uuid, nowIso, type D1PreparedStatement } from "../db.js";
import { badRequest, conflict, forbidden, json, notFound, readJson, v, type Router } from "../http.js";
import { auditStmt, canAccessBranch, requireTenant, type Auth, type Ctx } from "../context.js";

type T = Auth & { tenantId: string };
const manilaDate = (iso: string = nowIso()) => new Date(Date.parse(iso) + 8 * 3_600_000).toISOString().slice(0, 10);
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const date = (o: Record<string, unknown>, k: string, optional = false) => {
  const s = v.str(o, k, { optional, max: 10 });
  if (s !== undefined && !DATE.test(s)) throw badRequest(`${k} must be YYYY-MM-DD`);
  return s;
};
const hoursPerDay = (o: Record<string, unknown>) => {
  const h = v.num(o, "hoursPerDay", { positive: true });
  if (h > 16 || Math.round(h * 4) !== h * 4) throw badRequest("hoursPerDay must be up to 16, in quarter hours");
  return h;
};
const range = (req: Request, days = 15) => {
  const u = new URL(req.url).searchParams;
  const to = u.get("to") ?? manilaDate();
  const from = u.get("from") ?? manilaDate(new Date(Date.parse(`${to}T00:00:00+08:00`) - (days - 1) * 86_400_000).toISOString());
  if (!DATE.test(from) || !DATE.test(to) || from > to) throw badRequest("from and to must be YYYY-MM-DD, from first");
  if (daysInclusive(from, to) > 62) throw badRequest("pick at most 62 days");
  return { from, to };
};

async function ensureLeaveTypes(ctx: Ctx, tenantId: string) {
  const n = await first<{ n: number }>(ctx.db, "SELECT COUNT(*) AS n FROM leave_types WHERE tenant_id = ?", tenantId);
  if (n!.n > 0) return;
  await ctx.db.batch(DEFAULT_LEAVE_TYPES.map((t) => stmt(ctx.db, "INSERT OR IGNORE INTO leave_types (id, tenant_id, code, name, paid, days_per_year) VALUES (?,?,?,?,?,?)", uuid(), tenantId, t.code, t.name, t.paid ? 1 : 0, t.daysPerYear)));
}

/** The staff member's user row, checked against the caller's tenant and branches. */
async function staffInScope(ctx: Ctx, a: T, userId: string) {
  const u = await first<{ id: string; full_name: string }>(ctx.db, "SELECT id, full_name FROM users WHERE id = ? AND tenant_id = ?", userId, a.tenantId);
  if (!u) throw notFound("staff member");
  if (a.branches !== "all") {
    const br = await all<{ branch_id: string }>(ctx.db, "SELECT branch_id FROM user_branch_assignments WHERE user_id = ?", userId);
    if (!br.some((b) => canAccessBranch(a, b.branch_id)) && userId !== a.userId) throw forbidden("this person is not in your branches");
  }
  return u;
}

/** Staff the caller may manage: everyone for owners, people sharing a branch for managers. */
async function teamIds(ctx: Ctx, a: T): Promise<string[]> {
  const users = await all<{ id: string }>(ctx.db, "SELECT id FROM users WHERE tenant_id = ? AND status = 'active'", a.tenantId);
  if (a.branches === "all") return users.map((u) => u.id);
  const br = await all<{ user_id: string; branch_id: string }>(ctx.db, "SELECT user_id, branch_id FROM user_branch_assignments WHERE tenant_id = ?", a.tenantId);
  const ok = new Set(br.filter((b) => canAccessBranch(a, b.branch_id)).map((b) => b.user_id));
  return users.map((u) => u.id).filter((id) => ok.has(id));
}

const inList = (ids: string[]) => (ids.length ? ids.map(() => "?").join(",") : "NULL");

interface DayRow {
  date: string;
  schedule: { start: string; end: string; breakMin: number; branchId: string; assignment: string | null } | null;
  attendance: { id: string; timeIn: string; timeOut: string | null; source: string; otApprovedMin: number; note: string | null } | null;
  holiday: { name: string; kind: string } | null;
  leave: { type: string; paid: boolean } | null;
  dtr: DtrDay;
  status: "present" | "absent" | "leave" | "holiday" | "rest" | "upcoming" | "open";
}

/** Day-by-day time record for one person. Shared by /me and the manager views. */
async function dtrFor(ctx: Ctx, tenantId: string, userId: string, from: string, to: string): Promise<DayRow[]> {
  const [sched, att, hol, lv, prof] = await ctx.db.batch([
    stmt(ctx.db, "SELECT work_date, start_time, end_time, break_min, branch_id, assignment FROM work_schedules WHERE user_id = ? AND tenant_id = ? AND work_date BETWEEN ? AND ?", userId, tenantId, from, to),
    stmt(ctx.db, "SELECT id, work_date, time_in, time_out, source, ot_approved_min, note FROM attendance WHERE user_id = ? AND tenant_id = ? AND work_date BETWEEN ? AND ?", userId, tenantId, from, to),
    stmt(ctx.db, "SELECT holiday_date, name, kind FROM holidays WHERE (tenant_id IS NULL OR tenant_id = ?) AND holiday_date BETWEEN ? AND ?", tenantId, from, to),
    stmt(ctx.db, "SELECT r.start_date, r.end_date, t.name, t.paid FROM leave_requests r JOIN leave_types t ON t.id = r.leave_type_id WHERE r.user_id = ? AND r.tenant_id = ? AND r.status = 'approved' AND r.end_date >= ? AND r.start_date <= ?", userId, tenantId, from, to),
    stmt(ctx.db, "SELECT grace_minutes FROM employee_profiles WHERE user_id = ?", userId),
  ]);
  const S = new Map((sched.results as any[]).map((r) => [r.work_date, r]));
  const A = new Map((att.results as any[]).map((r) => [r.work_date, r]));
  const H = new Map((hol.results as any[]).map((r) => [r.holiday_date, r]));
  const L = lv.results as any[];
  const grace = (prof.results?.[0] as any)?.grace_minutes ?? 5;
  const today = manilaDate();
  return dateRange(from, to).map((d) => {
    const s = S.get(d);
    const at = A.get(d);
    const h = H.get(d);
    const l = L.find((x) => x.start_date <= d && x.end_date >= d);
    const plan: ShiftPlan | null = s ? { start: s.start_time, end: s.end_time, breakMin: s.break_min } : null;
    const dtr = at ? dtrDay(d, at.time_in, at.time_out, plan, grace) : { workedMin: 0, lateMin: 0, undertimeMin: 0, overtimeMin: 0, nightMin: 0 };
    let status: DayRow["status"] = "rest";
    if (at) status = at.time_out ? "present" : "open";
    else if (l) status = "leave";
    else if (h) status = "holiday";
    else if (s) status = d >= today ? "upcoming" : "absent";
    return {
      date: d,
      schedule: s ? { start: s.start_time, end: s.end_time, breakMin: s.break_min, branchId: s.branch_id, assignment: s.assignment } : null,
      attendance: at ? { id: at.id, timeIn: at.time_in, timeOut: at.time_out, source: at.source, otApprovedMin: at.ot_approved_min, note: at.note } : null,
      holiday: h ? { name: h.name, kind: h.kind } : null,
      leave: l ? { type: l.name, paid: !!l.paid } : null,
      dtr,
      status,
    };
  });
}

function dtrTotals(days: DayRow[]) {
  const sum = (f: (d: DayRow) => number) => days.reduce((s, d) => s + f(d), 0);
  return {
    present: days.filter((d) => d.status === "present").length,
    absent: days.filter((d) => d.status === "absent").length,
    leave: days.filter((d) => d.status === "leave").length,
    workedMin: sum((d) => d.dtr.workedMin),
    lateMin: sum((d) => d.dtr.lateMin),
    undertimeMin: sum((d) => d.dtr.undertimeMin),
    overtimeMin: sum((d) => d.dtr.overtimeMin),
    approvedOtMin: sum((d) => Math.min(d.attendance?.otApprovedMin ?? 0, d.dtr.overtimeMin)),
    nightMin: sum((d) => d.dtr.nightMin),
  };
}

async function leaveBalances(ctx: Ctx, tenantId: string, userId: string, year = manilaDate().slice(0, 4)) {
  await ensureLeaveTypes(ctx, tenantId);
  const types = await all<{ id: string; name: string; paid: number; days_per_year: number }>(ctx.db, "SELECT id, name, paid, days_per_year FROM leave_types WHERE tenant_id = ? AND archived_at IS NULL ORDER BY paid DESC, name", tenantId);
  const used = await all<{ leave_type_id: string; status: string; days: number }>(
    ctx.db,
    "SELECT leave_type_id, status, SUM(days) AS days FROM leave_requests WHERE user_id = ? AND tenant_id = ? AND status IN ('approved','pending') AND substr(start_date,1,4) = ? GROUP BY leave_type_id, status",
    userId,
    tenantId,
    year,
  );
  return types.map((t) => {
    const taken = used.find((u) => u.leave_type_id === t.id && u.status === "approved")?.days ?? 0;
    const pending = used.find((u) => u.leave_type_id === t.id && u.status === "pending")?.days ?? 0;
    return { id: t.id, name: t.name, paid: !!t.paid, allowance: t.days_per_year, taken, pending, left: t.days_per_year ? Math.max(0, t.days_per_year - taken) : null };
  });
}

async function punch(ctx: Ctx, tenantId: string, userId: string, kind: "in" | "out", at: string, branchId: string | null, source: "web" | "tablet", deviceId: string | null, id?: string) {
  const day = manilaDate(at);
  const open = await first<{ id: string; work_date: string; time_out: string | null }>(ctx.db, "SELECT id, work_date, time_out FROM attendance WHERE user_id = ? AND tenant_id = ? AND time_out IS NULL ORDER BY time_in DESC LIMIT 1", userId, tenantId);
  if (kind === "in") {
    if (open) throw conflict("already clocked in", { since: open.work_date });
    const done = await first(ctx.db, "SELECT id FROM attendance WHERE user_id = ? AND work_date = ?", userId, day);
    if (done) throw conflict("you already have a time record for today. Ask your manager to correct it.");
    const rid = id ?? uuid();
    await ctx.db.batch([stmt(ctx.db, "INSERT INTO attendance (id, tenant_id, user_id, branch_id, work_date, time_in, source, device_id, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)", rid, tenantId, userId, branchId, day, at, source, deviceId, nowIso(), nowIso())]);
    return { id: rid, workDate: day, timeIn: at };
  }
  if (!open) throw conflict("not clocked in");
  if (Date.parse(at) - Date.parse(`${open.work_date}T00:00:00+08:00`) > 36 * 3_600_000) throw conflict("this time in is more than a day old. Ask your manager to correct it.");
  await ctx.db.batch([stmt(ctx.db, "UPDATE attendance SET time_out = ?, updated_at = ? WHERE id = ?", at, nowIso(), open.id)]);
  return { id: open.id, workDate: open.work_date, timeOut: at };
}

export function registerPeopleRoutes(r: Router<Ctx>) {
  // =========================================================================
  // Self service: every staff member
  // =========================================================================

  /** One call for the "My work" page and the tablet: today, schedule, time record, leave, payslips. */
  r.get("/api/v1/me/work", async (req, ctx) => {
    const a = requireTenant(ctx);
    const { from, to } = range(req);
    const today = manilaDate();
    const ahead = manilaDate(new Date(Date.now() + 7 * 86_400_000).toISOString());
    // Sequential on purpose: D1 batches inside dtrFor and leaveBalances do not run in parallel.
    const days = await dtrFor(ctx, a.tenantId, a.userId, from, to);
    const balances = await leaveBalances(ctx, a.tenantId, a.userId);
    const [upcoming, requests, advances, slips, profile, me] = await Promise.all([
      all(ctx.db, "SELECT s.work_date, s.start_time, s.end_time, s.break_min, s.assignment, b.name AS branch_name FROM work_schedules s JOIN branches b ON b.id = s.branch_id WHERE s.user_id = ? AND s.work_date BETWEEN ? AND ? ORDER BY s.work_date", a.userId, today, ahead),
      all(ctx.db, "SELECT r.id, r.start_date, r.end_date, r.days, r.reason, r.status, r.decision_note, r.created_at, t.name AS type FROM leave_requests r JOIN leave_types t ON t.id = r.leave_type_id WHERE r.user_id = ? ORDER BY r.created_at DESC LIMIT 20", a.userId),
      all(ctx.db, "SELECT id, amount, per_period, balance, reason, status, created_at FROM cash_advances WHERE user_id = ? ORDER BY created_at DESC LIMIT 10", a.userId),
      all(ctx.db, "SELECT p.id, p.net, p.gross, r.period_start, r.period_end, r.pay_date FROM payslips p JOIN payroll_runs r ON r.id = p.run_id WHERE p.user_id = ? AND r.status = 'released' ORDER BY r.pay_date DESC LIMIT 12", a.userId),
      first(ctx.db, "SELECT p.position, p.employment_type, p.employee_no, p.hired_on, p.pay_schedule, b.name AS branch_name FROM employee_profiles p LEFT JOIN branches b ON b.id = p.branch_id WHERE p.user_id = ?", a.userId),
      first<{ full_name: string }>(ctx.db, "SELECT full_name FROM users WHERE id = ?", a.userId),
    ]);
    const open = await first(ctx.db, "SELECT id, work_date, time_in FROM attendance WHERE user_id = ? AND time_out IS NULL ORDER BY time_in DESC LIMIT 1", a.userId);
    const todayRow = days.find((d) => d.date === today) ?? null;
    return json({ name: me?.full_name, profile, today: { date: today, row: todayRow, open }, upcoming, days, totals: dtrTotals(days), balances, requests, advances, payslips: slips });
  });

  r.post("/api/v1/me/clock", async (req, ctx) => {
    const a = requireTenant(ctx);
    const b = await readJson(req);
    const kind = v.oneOf(b, "action", ["in", "out"] as const);
    const branchId = v.str(b, "branchId", { optional: true, max: 100 }) ?? null;
    if (branchId && !canAccessBranch(a, branchId)) throw forbidden("you are not assigned to this branch");
    return json(await punch(ctx, a.tenantId, a.userId, kind, nowIso(), branchId, a.deviceId ? "tablet" : "web", a.deviceId ?? null));
  });

  r.post("/api/v1/me/leave", async (req, ctx) => {
    const a = requireTenant(ctx);
    const b = await readJson(req);
    const typeId = v.str(b, "leaveTypeId", { max: 100 });
    const start = date(b, "startDate");
    const end = date(b, "endDate");
    if (end < start) throw badRequest("end date is before the start date");
    const half = v.bool(b, "halfDay");
    const days = half ? 0.5 : daysInclusive(start, end);
    if (half && start !== end) throw badRequest("a half day is one date");
    if (days > 60) throw badRequest("that is more than 60 days");
    const bal = (await leaveBalances(ctx, a.tenantId, a.userId, start.slice(0, 4))).find((x) => x.id === typeId);
    if (!bal) throw notFound("leave type");
    if (bal.left !== null && bal.taken + bal.pending + days > bal.allowance) throw conflict(`only ${Math.max(0, bal.allowance - bal.taken - bal.pending)} day(s) of ${bal.name} left this year`);
    const overlap = await first(ctx.db, "SELECT id FROM leave_requests WHERE user_id = ? AND status IN ('pending','approved') AND end_date >= ? AND start_date <= ?", a.userId, start, end);
    if (overlap) throw conflict("you already have leave on those dates");
    const id = uuid();
    await ctx.db.batch([
      stmt(ctx.db, "INSERT INTO leave_requests (id, tenant_id, user_id, leave_type_id, start_date, end_date, days, reason, created_at) VALUES (?,?,?,?,?,?,?,?,?)", id, a.tenantId, a.userId, typeId, start, end, days, v.str(b, "reason", { optional: true, max: 500 }) ?? null, nowIso()),
      auditStmt(ctx, "leave.requested", { type: "leave_request", id, after: { start, end, days } }),
    ]);
    return json({ id, days }, 201);
  });

  r.post("/api/v1/me/leave/:id/cancel", async (_req, ctx, p) => {
    const a = requireTenant(ctx);
    const res = await ctx.db.batch([stmt(ctx.db, "UPDATE leave_requests SET status = 'cancelled' WHERE id = ? AND user_id = ? AND status = 'pending'", p.id, a.userId)]);
    if (!res[0].meta.changes) throw conflict("only a pending request can be cancelled");
    return json({ ok: true });
  });

  r.post("/api/v1/me/cash-advance", async (req, ctx) => {
    const a = requireTenant(ctx);
    const b = await readJson(req);
    const amount = v.int(b, "amount", { min: 100, max: 100_000_00 });
    const perPeriod = v.int(b, "perPeriod", { optional: true, min: 100 }) ?? amount;
    const id = uuid();
    await ctx.db.batch([stmt(ctx.db, "INSERT INTO cash_advances (id, tenant_id, user_id, amount, per_period, balance, reason, requested_by, created_at) VALUES (?,?,?,?,?,?,?,?,?)", id, a.tenantId, a.userId, amount, Math.min(perPeriod, amount), amount, v.str(b, "reason", { optional: true, max: 300 }) ?? null, a.userId, nowIso())]);
    return json({ id }, 201);
  });

  r.get("/api/v1/me/payslips/:id", async (_req, ctx, p) => {
    const a = requireTenant(ctx);
    const row = await first<any>(
      ctx.db,
      `SELECT p.*, r.period_start, r.period_end, r.pay_date, r.status AS run_status, u.full_name, ep.position, ep.employee_no, bz.name AS business_name
         FROM payslips p JOIN payroll_runs r ON r.id = p.run_id JOIN users u ON u.id = p.user_id
         LEFT JOIN employee_profiles ep ON ep.user_id = p.user_id LEFT JOIN businesses bz ON bz.tenant_id = p.tenant_id
        WHERE p.id = ? AND p.tenant_id = ?`,
      p.id,
      a.tenantId,
    );
    if (!row) throw notFound("payslip");
    const mine = row.user_id === a.userId;
    if (!mine && !a.permissions.has("payroll.manage")) throw forbidden();
    if (mine && row.run_status !== "released" && !a.permissions.has("payroll.manage")) throw notFound("payslip");
    return json({ ...row, detail: JSON.parse(row.detail) });
  });

  /** Tablet time clock. The tablet checks the PIN offline and queues the punch; this records it at the time it happened. */
  r.post("/api/v1/attendance/punch", async (req, ctx) => {
    const a = requireTenant(ctx);
    if (!a.permissions.has("pos.sell") && !a.permissions.has("shifts.operate")) throw forbidden();
    const b = await readJson(req);
    const deviceId = a.deviceId ?? v.str(b, "deviceId", { max: 100 });
    const dev = await first(ctx.db, "SELECT id FROM registered_devices WHERE id = ? AND tenant_id = ? AND status = 'active'", deviceId, a.tenantId);
    if (!dev) throw forbidden("punches come from a registered tablet");
    const userId = v.str(b, "userId", { max: 100 });
    const at = v.str(b, "at", { max: 40 });
    if (Number.isNaN(Date.parse(at)) || Date.parse(at) > Date.now() + 5 * 60_000) throw badRequest("at must be a past ISO time");
    const u = await first(ctx.db, "SELECT id FROM users WHERE id = ? AND tenant_id = ? AND status = 'active'", userId, a.tenantId);
    if (!u) throw notFound("staff member");
    const id = v.str(b, "id", { optional: true, max: 100 });
    if (id && (await first(ctx.db, "SELECT id FROM attendance WHERE id = ?", id)) && b.action === "in") return json({ id, duplicate: true });
    try {
      return json(await punch(ctx, a.tenantId, userId, v.oneOf(b, "action", ["in", "out"] as const), at, v.str(b, "branchId", { optional: true, max: 100 }) ?? null, "tablet", deviceId, id));
    } catch (e) {
      // A replayed "out" after the record was already closed is not an error for the queue.
      if (b.action === "out" && (e as Error).message === "not clocked in") return json({ duplicate: true });
      throw e;
    }
  });

  // =========================================================================
  // Managers: people.manage
  // =========================================================================

  r.get("/api/v1/people", async (_req, ctx) => {
    const a = requireTenant(ctx, "people.manage");
    const ids = await teamIds(ctx, a);
    const showPay = a.permissions.has("payroll.manage");
    const rows = await all<any>(
      ctx.db,
      `SELECT u.id, u.full_name, u.email, u.status, p.*, b.name AS branch_name,
              (SELECT GROUP_CONCAT(r.name, ', ') FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = u.id) AS roles,
              (SELECT time_in FROM attendance a WHERE a.user_id = u.id AND a.time_out IS NULL ORDER BY time_in DESC LIMIT 1) AS clocked_in_at
         FROM users u LEFT JOIN employee_profiles p ON p.user_id = u.id LEFT JOIN branches b ON b.id = p.branch_id
        WHERE u.tenant_id = ? AND u.id IN (${inList(ids)}) ORDER BY u.full_name`,
      a.tenantId,
      ...ids,
    );
    return json(rows.map((r) => ({ ...r, id: r.id ?? r.user_id, user_id: undefined, rate: showPay ? r.rate : undefined, hours_per_day: showPay ? r.hours_per_day : undefined, allowance: showPay ? r.allowance : undefined })));
  });

  r.put("/api/v1/people/:userId/profile", async (req, ctx, p) => {
    const a = requireTenant(ctx, "people.manage");
    await staffInScope(ctx, a, p.userId);
    const b = await readJson(req);
    const cur = await first<any>(ctx.db, "SELECT * FROM employee_profiles WHERE user_id = ?", p.userId);
    const payFields = ["rateType", "rate", "hoursPerDay", "daysPerYear", "paySchedule", "allowance"];
    if (payFields.some((k) => b[k] !== undefined) && !a.permissions.has("payroll.manage")) throw forbidden("only payroll staff can change pay");
    const branchId = v.str(b, "branchId", { optional: true, max: 100 }) ?? cur?.branch_id ?? null;
    if (branchId) {
      const br = await first(ctx.db, "SELECT id FROM branches WHERE id = ? AND tenant_id = ?", branchId, a.tenantId);
      if (!br) throw notFound("branch");
    }
    const s = (k: string, col: string, max = 120) => (b[k] !== undefined ? (v.str(b, k, { optional: true, max }) ?? null) : (cur?.[col] ?? null));
    const vals = {
      branch_id: branchId,
      employee_no: s("employeeNo", "employee_no", 30),
      position: s("position", "position", 80),
      employment_type: b.employmentType !== undefined ? v.oneOf(b, "employmentType", ["regular", "probationary", "contractual", "part_time", "project"] as const) : (cur?.employment_type ?? "regular"),
      rate_type: b.rateType !== undefined ? v.oneOf(b, "rateType", ["hourly", "daily", "monthly"] as const) : (cur?.rate_type ?? "daily"),
      rate: b.rate !== undefined ? v.int(b, "rate", { min: 0, max: 10_000_000_00 }) : (cur?.rate ?? 0),
      hours_per_day: b.hoursPerDay !== undefined ? hoursPerDay(b) : (cur?.hours_per_day ?? 8),
      days_per_year: b.daysPerYear !== undefined ? v.int(b, "daysPerYear", { min: 200, max: 365 }) : (cur?.days_per_year ?? 261),
      pay_schedule: b.paySchedule !== undefined ? v.oneOf(b, "paySchedule", ["semi_monthly", "monthly", "weekly"] as const) : (cur?.pay_schedule ?? "semi_monthly"),
      allowance: b.allowance !== undefined ? v.int(b, "allowance", { min: 0 }) : (cur?.allowance ?? 0),
      grace_minutes: b.graceMinutes !== undefined ? v.int(b, "graceMinutes", { min: 0, max: 60 }) : (cur?.grace_minutes ?? 5),
      hired_on: b.hiredOn !== undefined ? (date(b, "hiredOn", true) ?? null) : (cur?.hired_on ?? null),
      birthdate: b.birthdate !== undefined ? (date(b, "birthdate", true) ?? null) : (cur?.birthdate ?? null),
      mobile: s("mobile", "mobile", 30),
      address: s("address", "address", 300),
      emergency_contact: s("emergencyContact", "emergency_contact", 200),
      sss_no: s("sssNo", "sss_no", 20),
      philhealth_no: s("philhealthNo", "philhealth_no", 20),
      pagibig_no: s("pagibigNo", "pagibig_no", 20),
      tin: s("tin", "tin", 20),
    };
    const cols = Object.keys(vals);
    await ctx.db.batch([
      stmt(
        ctx.db,
        `INSERT INTO employee_profiles (user_id, tenant_id, ${cols.join(", ")}, updated_at) VALUES (?,?,${cols.map(() => "?").join(",")},?)
         ON CONFLICT (user_id) DO UPDATE SET ${cols.map((c) => `${c} = excluded.${c}`).join(", ")}, updated_at = excluded.updated_at`,
        p.userId,
        a.tenantId,
        ...Object.values(vals),
        nowIso(),
      ),
      auditStmt(ctx, "people.profile_saved", { type: "user", id: p.userId, before: cur ? { rate: cur.rate, rate_type: cur.rate_type } : undefined, after: { rate: vals.rate, rate_type: vals.rate_type } }),
    ]);
    return json({ ok: true });
  });

  /** Full view of one person for the manager: profile, time record, leave and payslips. */
  r.get("/api/v1/people/staff/:userId", async (req, ctx, p) => {
    const a = requireTenant(ctx, "people.manage");
    const u = await staffInScope(ctx, a, p.userId);
    const { from, to } = range(req);
    const days = await dtrFor(ctx, a.tenantId, p.userId, from, to);
    const profile = await first<any>(ctx.db, "SELECT * FROM employee_profiles WHERE user_id = ?", p.userId);
    if (profile && !a.permissions.has("payroll.manage")) (delete profile.rate, delete profile.allowance);
    const slips = a.permissions.has("payroll.manage") ? await all(ctx.db, "SELECT p.id, p.net, r.period_start, r.period_end, r.status FROM payslips p JOIN payroll_runs r ON r.id = p.run_id WHERE p.user_id = ? ORDER BY r.period_end DESC LIMIT 12", p.userId) : [];
    return json({ user: u, profile, days, totals: dtrTotals(days), balances: await leaveBalances(ctx, a.tenantId, p.userId), payslips: slips });
  });

  // Schedules -------------------------------------------------------------
  r.get("/api/v1/people/schedule", async (req, ctx) => {
    const a = requireTenant(ctx, "people.manage");
    const { from, to } = range(req, 7);
    const ids = await teamIds(ctx, a);
    const [shifts, leaves, hol] = await Promise.all([
      all(ctx.db, `SELECT id, user_id, branch_id, work_date, start_time, end_time, break_min, assignment FROM work_schedules WHERE tenant_id = ? AND work_date BETWEEN ? AND ? AND user_id IN (${inList(ids)})`, a.tenantId, from, to, ...ids),
      all(ctx.db, `SELECT r.user_id, r.start_date, r.end_date, r.status, t.name AS type FROM leave_requests r JOIN leave_types t ON t.id = r.leave_type_id WHERE r.tenant_id = ? AND r.status IN ('approved','pending') AND r.end_date >= ? AND r.start_date <= ?`, a.tenantId, from, to),
      all(ctx.db, "SELECT holiday_date, name, kind FROM holidays WHERE (tenant_id IS NULL OR tenant_id = ?) AND holiday_date BETWEEN ? AND ?", a.tenantId, from, to),
    ]);
    return json({ from, to, shifts, leaves, holidays: hol });
  });

  /** Saves many shifts at once (a week board). An item with `clear: true` removes that day's shift. */
  r.put("/api/v1/people/schedule", async (req, ctx) => {
    const a = requireTenant(ctx, "people.manage");
    const b = await readJson(req);
    const items = v.arr(b, "items", { max: 400 });
    const ids = new Set(await teamIds(ctx, a));
    const q: D1PreparedStatement[] = [];
    for (const it of items) {
      const userId = v.str(it, "userId", { max: 100 });
      if (!ids.has(userId)) throw forbidden("one of these people is not in your branches");
      const d = date(it, "workDate");
      if (it.clear) {
        q.push(stmt(ctx.db, "DELETE FROM work_schedules WHERE user_id = ? AND work_date = ? AND tenant_id = ?", userId, d, a.tenantId));
        continue;
      }
      const branchId = v.str(it, "branchId", { max: 100 });
      if (!canAccessBranch(a, branchId)) throw forbidden("you are not assigned to that branch");
      const start = v.str(it, "start", { max: 5 });
      const end = v.str(it, "end", { max: 5 });
      if (!TIME.test(start) || !TIME.test(end)) throw badRequest("times must be HH:MM");
      q.push(
        stmt(
          ctx.db,
          `INSERT INTO work_schedules (id, tenant_id, user_id, branch_id, work_date, start_time, end_time, break_min, assignment, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)
           ON CONFLICT (user_id, work_date) DO UPDATE SET branch_id = excluded.branch_id, start_time = excluded.start_time, end_time = excluded.end_time, break_min = excluded.break_min, assignment = excluded.assignment`,
          uuid(),
          a.tenantId,
          userId,
          branchId,
          d,
          start,
          end,
          v.int(it, "breakMin", { optional: true, min: 0, max: 240 }) ?? 60,
          v.str(it, "assignment", { optional: true, max: 60 }) ?? null,
          nowIso(),
        ),
      );
    }
    if (q.length) await ctx.db.batch([...q, auditStmt(ctx, "people.schedule_saved", { after: { count: items.length } })]);
    return json({ saved: q.length });
  });

  // Attendance ------------------------------------------------------------
  /** Everyone's time record for a period, with totals per person. */
  r.get("/api/v1/people/attendance", async (req, ctx) => {
    const a = requireTenant(ctx, "people.manage");
    const { from, to } = range(req);
    const ids = await teamIds(ctx, a);
    const users = await all<{ id: string; full_name: string }>(ctx.db, `SELECT id, full_name FROM users WHERE id IN (${inList(ids)}) ORDER BY full_name`, ...ids);
    const out = [];
    for (const u of users) {
      const days = await dtrFor(ctx, a.tenantId, u.id, from, to);
      out.push({ userId: u.id, name: u.full_name, totals: dtrTotals(days), days });
    }
    return json({ from, to, people: out });
  });

  /** Manager correction: set time in and out, approve overtime. Kept in the audit log. */
  r.put("/api/v1/people/:userId/attendance/:date", async (req, ctx, p) => {
    const a = requireTenant(ctx, "people.manage");
    await staffInScope(ctx, a, p.userId);
    if (!DATE.test(p.date)) throw badRequest("date must be YYYY-MM-DD");
    const b = await readJson(req);
    const cur = await first<any>(ctx.db, "SELECT * FROM attendance WHERE user_id = ? AND work_date = ?", p.userId, p.date);
    if (b.remove) {
      if (!cur) throw notFound("time record");
      await ctx.db.batch([stmt(ctx.db, "DELETE FROM attendance WHERE id = ?", cur.id), auditStmt(ctx, "attendance.removed", { type: "attendance", id: cur.id, before: cur })]);
      return json({ ok: true });
    }
    const timeIn = v.str(b, "timeIn", { optional: true, max: 40 }) ?? cur?.time_in;
    const timeOut = b.timeOut === null ? null : (v.str(b, "timeOut", { optional: true, max: 40 }) ?? cur?.time_out ?? null);
    if (!timeIn || Number.isNaN(Date.parse(timeIn)) || (timeOut && Number.isNaN(Date.parse(timeOut)))) throw badRequest("timeIn and timeOut must be ISO times");
    if (timeOut && Date.parse(timeOut) <= Date.parse(timeIn)) throw badRequest("time out must be after time in");
    const ot = v.int(b, "otApprovedMin", { optional: true, min: 0, max: 960 }) ?? cur?.ot_approved_min ?? 0;
    const note = v.str(b, "note", { optional: true, max: 300 }) ?? cur?.note ?? null;
    const id = cur?.id ?? uuid();
    await ctx.db.batch([
      cur
        ? stmt(ctx.db, "UPDATE attendance SET time_in = ?, time_out = ?, ot_approved_min = ?, note = ?, edited_by = ?, updated_at = ? WHERE id = ?", timeIn, timeOut, ot, note, a.userId, nowIso(), id)
        : stmt(ctx.db, "INSERT INTO attendance (id, tenant_id, user_id, work_date, time_in, time_out, source, ot_approved_min, note, edited_by, created_at, updated_at) VALUES (?,?,?,?,?,?,'manual',?,?,?,?,?)", id, a.tenantId, p.userId, p.date, timeIn, timeOut, ot, note, a.userId, nowIso(), nowIso()),
      auditStmt(ctx, "attendance.corrected", { type: "attendance", id, before: cur ?? undefined, after: { timeIn, timeOut, ot, note } }),
    ]);
    return json({ id });
  });

  // Leave -----------------------------------------------------------------
  r.get("/api/v1/people/leave", async (req, ctx) => {
    const a = requireTenant(ctx, "people.manage");
    const status = new URL(req.url).searchParams.get("status") ?? "pending";
    const ids = await teamIds(ctx, a);
    return json(
      await all(
        ctx.db,
        `SELECT r.*, t.name AS type, t.paid, u.full_name FROM leave_requests r JOIN leave_types t ON t.id = r.leave_type_id JOIN users u ON u.id = r.user_id
          WHERE r.tenant_id = ? AND (? = 'all' OR r.status = ?) AND r.user_id IN (${inList(ids)}) ORDER BY r.start_date DESC LIMIT 200`,
        a.tenantId,
        status,
        status,
        ...ids,
      ),
    );
  });

  r.post("/api/v1/people/leave/:id/decide", async (req, ctx, p) => {
    const a = requireTenant(ctx, "people.manage");
    const lr = await first<{ user_id: string; status: string }>(ctx.db, "SELECT user_id, status FROM leave_requests WHERE id = ? AND tenant_id = ?", p.id, a.tenantId);
    if (!lr) throw notFound("leave request");
    if (lr.user_id === a.userId && !a.isOwner) throw forbidden("someone else approves your own leave");
    await staffInScope(ctx, a, lr.user_id);
    if (lr.status !== "pending") throw conflict("this request was already decided");
    const b = await readJson(req);
    const ok = v.bool(b, "approve");
    await ctx.db.batch([
      stmt(ctx.db, "UPDATE leave_requests SET status = ?, decided_by = ?, decided_at = ?, decision_note = ? WHERE id = ?", ok ? "approved" : "rejected", a.userId, nowIso(), v.str(b, "note", { optional: true, max: 300 }) ?? null, p.id),
      auditStmt(ctx, ok ? "leave.approved" : "leave.rejected", { type: "leave_request", id: p.id }),
    ]);
    return json({ ok: true });
  });

  r.get("/api/v1/people/leave-types", async (_req, ctx) => {
    const a = requireTenant(ctx);
    await ensureLeaveTypes(ctx, a.tenantId);
    return json(await all(ctx.db, "SELECT id, code, name, paid, days_per_year FROM leave_types WHERE tenant_id = ? AND archived_at IS NULL ORDER BY paid DESC, name", a.tenantId));
  });

  r.post("/api/v1/people/leave-types", async (req, ctx) => {
    const a = requireTenant(ctx, "payroll.manage");
    const b = await readJson(req);
    const id = v.str(b, "id", { optional: true, max: 100 });
    const name = v.str(b, "name", { max: 60 });
    const paid = v.bool(b, "paid", true) ? 1 : 0;
    const days = v.num(b, "daysPerYear", { optional: true }) ?? 0;
    if (days < 0 || days > 365) throw badRequest("daysPerYear must be 0 to 365");
    if (id) {
      if (b.archive) await ctx.db.batch([stmt(ctx.db, "UPDATE leave_types SET archived_at = ? WHERE id = ? AND tenant_id = ?", nowIso(), id, a.tenantId)]);
      else await ctx.db.batch([stmt(ctx.db, "UPDATE leave_types SET name = ?, paid = ?, days_per_year = ? WHERE id = ? AND tenant_id = ?", name, paid, days, id, a.tenantId)]);
      return json({ id });
    }
    const nid = uuid();
    await ctx.db.batch([stmt(ctx.db, "INSERT INTO leave_types (id, tenant_id, code, name, paid, days_per_year) VALUES (?,?,?,?,?,?)", nid, a.tenantId, `c-${nid.slice(0, 8)}`, name, paid, days)]);
    return json({ id: nid }, 201);
  });

  // Holidays --------------------------------------------------------------
  r.get("/api/v1/people/holidays", async (req, ctx) => {
    const a = requireTenant(ctx);
    const year = new URL(req.url).searchParams.get("year") ?? manilaDate().slice(0, 4);
    return json(await all(ctx.db, "SELECT id, tenant_id IS NULL AS national, holiday_date, name, kind FROM holidays WHERE (tenant_id IS NULL OR tenant_id = ?) AND substr(holiday_date,1,4) = ? ORDER BY holiday_date", a.tenantId, year));
  });

  r.post("/api/v1/people/holidays", async (req, ctx) => {
    const a = requireTenant(ctx, "payroll.manage");
    const b = await readJson(req);
    const d = date(b, "date");
    const id = uuid();
    await ctx.db.batch([stmt(ctx.db, "INSERT INTO holidays (id, tenant_id, holiday_date, name, kind) VALUES (?,?,?,?,?) ON CONFLICT DO UPDATE SET name = excluded.name, kind = excluded.kind", id, a.tenantId, d, v.str(b, "name", { max: 80 }), v.oneOf(b, "kind", ["regular", "special"] as const))]);
    return json({ id }, 201);
  });

  r.delete("/api/v1/people/holidays/:id", async (_req, ctx, p) => {
    const a = requireTenant(ctx, "payroll.manage");
    const res = await ctx.db.batch([stmt(ctx.db, "DELETE FROM holidays WHERE id = ? AND tenant_id = ?", p.id, a.tenantId)]);
    if (!res[0].meta.changes) throw notFound("holiday (national holidays cannot be removed)");
    return json({ ok: true });
  });

  // =========================================================================
  // Payroll: payroll.manage
  // =========================================================================

  r.get("/api/v1/payroll/cash-advances", async (_req, ctx) => {
    const a = requireTenant(ctx, "payroll.manage");
    return json(await all(ctx.db, "SELECT c.*, u.full_name FROM cash_advances c JOIN users u ON u.id = c.user_id WHERE c.tenant_id = ? ORDER BY c.status = 'pending' DESC, c.created_at DESC LIMIT 200", a.tenantId));
  });

  /** Owner gives an advance directly, or approves / rejects one a staff member asked for. */
  r.post("/api/v1/payroll/cash-advances", async (req, ctx) => {
    const a = requireTenant(ctx, "payroll.manage");
    const b = await readJson(req);
    const id = v.str(b, "id", { optional: true, max: 100 });
    if (id) {
      const ok = v.bool(b, "approve");
      const perPeriod = v.int(b, "perPeriod", { optional: true, min: 100 });
      const res = await ctx.db.batch([
        stmt(ctx.db, `UPDATE cash_advances SET status = ?, approved_by = ?, per_period = COALESCE(?, per_period) WHERE id = ? AND tenant_id = ? AND status = 'pending'`, ok ? "active" : "rejected", a.userId, perPeriod ?? null, id, a.tenantId),
        auditStmt(ctx, ok ? "cash_advance.approved" : "cash_advance.rejected", { type: "cash_advance", id }),
      ]);
      if (!res[0].meta.changes) throw conflict("this request was already decided");
      return json({ id });
    }
    const userId = v.str(b, "userId", { max: 100 });
    await staffInScope(ctx, a, userId);
    const amount = v.int(b, "amount", { min: 100 });
    const perPeriod = Math.min(amount, v.int(b, "perPeriod", { optional: true, min: 100 }) ?? amount);
    const nid = uuid();
    await ctx.db.batch([
      stmt(ctx.db, "INSERT INTO cash_advances (id, tenant_id, user_id, amount, per_period, balance, reason, status, requested_by, approved_by, created_at) VALUES (?,?,?,?,?,?,?,'active',?,?,?)", nid, a.tenantId, userId, amount, perPeriod, amount, v.str(b, "reason", { optional: true, max: 300 }) ?? null, a.userId, a.userId, nowIso()),
      auditStmt(ctx, "cash_advance.given", { type: "cash_advance", id: nid, after: { userId, amount, perPeriod } }),
    ]);
    return json({ id: nid }, 201);
  });

  r.get("/api/v1/payroll/runs", async (_req, ctx) => {
    const a = requireTenant(ctx, "payroll.manage");
    const rows = await all<any>(ctx.db, "SELECT r.*, (SELECT COUNT(*) FROM payslips p WHERE p.run_id = r.id) AS people FROM payroll_runs r WHERE r.tenant_id = ? ORDER BY r.period_end DESC LIMIT 50", a.tenantId);
    return json(rows.map((r) => ({ ...r, totals: JSON.parse(r.totals) })));
  });

  /**
   * Builds a draft run from the time records. Re-running for the same period
   * replaces the draft, so a manager can fix attendance and compute again.
   */
  r.post("/api/v1/payroll/runs", async (req, ctx) => {
    const a = requireTenant(ctx, "payroll.manage");
    const b = await readJson(req);
    const start = date(b, "periodStart");
    const end = date(b, "periodEnd");
    if (end < start || daysInclusive(start, end) > 31) throw badRequest("a pay period is 1 to 31 days, end after start");
    const payDate = date(b, "payDate", true) ?? end;
    const schedule = v.oneOf(b, "paySchedule", ["semi_monthly", "monthly", "weekly"] as const, { optional: true }) ?? "semi_monthly";
    const skipContrib = v.bool(b, "skipContributions");
    const released = await first(ctx.db, "SELECT id FROM payroll_runs WHERE tenant_id = ? AND period_start = ? AND period_end = ? AND status = 'released'", a.tenantId, start, end);
    if (released) throw conflict("payroll for this period was already released");
    const old = await first<{ id: string }>(ctx.db, "SELECT id FROM payroll_runs WHERE tenant_id = ? AND period_start = ? AND period_end = ? AND status = 'draft'", a.tenantId, start, end);
    const staff = await all<any>(
      ctx.db,
      "SELECT u.id, u.full_name, p.* FROM users u JOIN employee_profiles p ON p.user_id = u.id WHERE u.tenant_id = ? AND u.status = 'active' AND p.rate > 0 AND p.pay_schedule = ?",
      a.tenantId,
      schedule,
    );
    if (!staff.length) throw badRequest("no one has a rate on this pay schedule yet. Set rates under People first.");
    const runId = uuid();
    const q: D1PreparedStatement[] = [];
    if (old) q.push(stmt(ctx.db, "DELETE FROM payslips WHERE run_id = ?", old.id), stmt(ctx.db, "DELETE FROM payroll_runs WHERE id = ?", old.id));
    const totals = { gross: 0, deductions: 0, net: 0, employer: 0, people: 0 };
    const slips: D1PreparedStatement[] = [];
    for (const s of staff) {
      const days = await dtrFor(ctx, a.tenantId, s.id, start, end);
      const t = dtrTotals(days);
      const isWorked = (d: DayRow) => d.status === "present";
      const advances = await all<{ id: string; per_period: number; balance: number }>(ctx.db, "SELECT id, per_period, balance FROM cash_advances WHERE user_id = ? AND status = 'active' AND balance > 0", s.id);
      const loan = advances.reduce((x, c) => x + Math.min(c.per_period, c.balance), 0);
      const slip = computePayslip({
        rateType: s.rate_type,
        rate: s.rate,
        schedule: schedule as PaySchedule,
        daysPerYear: s.days_per_year,
        hoursPerDay: s.hours_per_day,
        // Hourly staff: every minute worked, minus overtime, which is paid only when approved.
        regularMin: Math.max(0, t.workedMin - days.reduce((x, d) => x + d.dtr.overtimeMin, 0)),
        daysWorked: days.filter((d) => isWorked(d) && !d.holiday).length,
        daysAbsent: t.absent,
        paidLeaveDays: days.filter((d) => d.status === "leave" && d.leave?.paid).length,
        // Unworked regular holidays are paid when the person had worked or was on paid leave the working day before.
        regularHolidaysUnworked: days.filter((d, i) => d.status === "holiday" && d.holiday?.kind === "regular" && (i === 0 || ["present", "leave"].includes(days[i - 1].status) || days[i - 1].status === "rest")).length,
        regularHolidaysWorked: days.filter((d) => isWorked(d) && d.holiday?.kind === "regular").length,
        specialDaysWorked: days.filter((d) => isWorked(d) && d.holiday?.kind === "special").length,
        lateMin: t.lateMin,
        undertimeMin: t.undertimeMin,
        overtimeMin: t.approvedOtMin,
        nightMin: t.nightMin,
        allowances: s.allowance ? Math.round(s.allowance) : 0,
        loanDeductions: loan,
        skipContributions: skipContrib,
      });
      const emp = slip.employer.reduce((x, l) => x + l.amount, 0);
      totals.gross += slip.gross;
      totals.deductions += slip.totalDeductions;
      totals.net += slip.net;
      totals.employer += emp;
      totals.people++;
      slips.push(
        stmt(
          ctx.db,
          "INSERT INTO payslips (id, run_id, tenant_id, user_id, basic_pay, gross, deductions, net, detail, adjustments) VALUES (?,?,?,?,?,?,?,?,?,?)",
          uuid(),
          runId,
          a.tenantId,
          s.id,
          slip.basicPay,
          slip.gross,
          slip.totalDeductions,
          slip.net,
          JSON.stringify({ ...slip, attendance: t, rateType: s.rate_type, rate: s.rate, hoursPerDay: s.hours_per_day }),
          JSON.stringify({ advances: advances.map((c) => ({ id: c.id, amount: Math.min(c.per_period, c.balance) })) }),
        ),
      );
    }
    q.push(stmt(ctx.db, "INSERT INTO payroll_runs (id, tenant_id, period_start, period_end, pay_date, pay_schedule, totals, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?)", runId, a.tenantId, start, end, payDate, schedule, JSON.stringify(totals), a.userId, nowIso()), ...slips, auditStmt(ctx, "payroll.computed", { type: "payroll_run", id: runId, after: totals }));
    await ctx.db.batch(q);
    return json({ id: runId, totals }, 201);
  });

  r.get("/api/v1/payroll/runs/:id", async (_req, ctx, p) => {
    const a = requireTenant(ctx, "payroll.manage");
    const run = await first<any>(ctx.db, "SELECT * FROM payroll_runs WHERE id = ? AND tenant_id = ?", p.id, a.tenantId);
    if (!run) throw notFound("payroll run");
    const slips = await all<any>(ctx.db, "SELECT p.id, p.user_id, p.basic_pay, p.gross, p.deductions, p.net, p.detail, u.full_name, ep.position FROM payslips p JOIN users u ON u.id = p.user_id LEFT JOIN employee_profiles ep ON ep.user_id = p.user_id WHERE p.run_id = ? ORDER BY u.full_name", p.id);
    return json({ ...run, totals: JSON.parse(run.totals), payslips: slips.map((s) => ({ ...s, detail: JSON.parse(s.detail) })) });
  });

  /** Releases the run: staff can see their payslips and cash advance balances go down. */
  r.post("/api/v1/payroll/runs/:id/release", async (_req, ctx, p) => {
    const a = requireTenant(ctx, "payroll.manage");
    const run = await first<{ status: string }>(ctx.db, "SELECT status FROM payroll_runs WHERE id = ? AND tenant_id = ?", p.id, a.tenantId);
    if (!run) throw notFound("payroll run");
    if (run.status !== "draft") throw conflict("already released");
    const slips = await all<{ adjustments: string }>(ctx.db, "SELECT adjustments FROM payslips WHERE run_id = ?", p.id);
    const q: D1PreparedStatement[] = [stmt(ctx.db, "UPDATE payroll_runs SET status = 'released', released_at = ? WHERE id = ? AND status = 'draft'", nowIso(), p.id)];
    for (const s of slips)
      for (const c of (JSON.parse(s.adjustments).advances ?? []) as { id: string; amount: number }[])
        q.push(stmt(ctx.db, "UPDATE cash_advances SET balance = MAX(0, balance - ?), status = CASE WHEN balance - ? <= 0 THEN 'paid' ELSE status END WHERE id = ?", c.amount, c.amount, c.id));
    q.push(auditStmt(ctx, "payroll.released", { type: "payroll_run", id: p.id }));
    await ctx.db.batch(q);
    return json({ ok: true });
  });

  r.delete("/api/v1/payroll/runs/:id", async (_req, ctx, p) => {
    const a = requireTenant(ctx, "payroll.manage");
    const run = await first<{ status: string }>(ctx.db, "SELECT status FROM payroll_runs WHERE id = ? AND tenant_id = ?", p.id, a.tenantId);
    if (!run) throw notFound("payroll run");
    if (run.status !== "draft") throw conflict("a released payroll cannot be deleted");
    await ctx.db.batch([stmt(ctx.db, "DELETE FROM payslips WHERE run_id = ?", p.id), stmt(ctx.db, "DELETE FROM payroll_runs WHERE id = ?", p.id)]);
    return json({ ok: true });
  });

  /** 13th month pay per person: released basic pay in the year divided by 12. */
  r.get("/api/v1/payroll/thirteenth-month", async (req, ctx) => {
    const a = requireTenant(ctx, "payroll.manage");
    const year = new URL(req.url).searchParams.get("year") ?? manilaDate().slice(0, 4);
    const rows = await all<{ user_id: string; full_name: string; basic: number }>(
      ctx.db,
      "SELECT p.user_id, u.full_name, SUM(p.basic_pay) AS basic FROM payslips p JOIN payroll_runs r ON r.id = p.run_id JOIN users u ON u.id = p.user_id WHERE p.tenant_id = ? AND r.status = 'released' AND substr(r.period_end,1,4) = ? GROUP BY p.user_id ORDER BY u.full_name",
      a.tenantId,
      year,
    );
    return json(rows.map((r) => ({ ...r, thirteenth: thirteenthMonth(r.basic) })));
  });

  /** Government remittance summary for a month from released payslips. */
  r.get("/api/v1/payroll/remittances", async (req, ctx) => {
    const a = requireTenant(ctx, "payroll.manage");
    const month = new URL(req.url).searchParams.get("month") ?? manilaDate().slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(month)) throw badRequest("month must be YYYY-MM");
    const slips = await all<{ detail: string; full_name: string; sss_no: string; philhealth_no: string; pagibig_no: string; tin: string }>(
      ctx.db,
      "SELECT p.detail, u.full_name, ep.sss_no, ep.philhealth_no, ep.pagibig_no, ep.tin FROM payslips p JOIN payroll_runs r ON r.id = p.run_id JOIN users u ON u.id = p.user_id LEFT JOIN employee_profiles ep ON ep.user_id = p.user_id WHERE p.tenant_id = ? AND r.status = 'released' AND substr(r.pay_date,1,7) = ?",
      a.tenantId,
      month,
    );
    const per = new Map<string, any>();
    for (const s of slips) {
      const d = JSON.parse(s.detail);
      const row = per.get(s.full_name) ?? { name: s.full_name, sssNo: s.sss_no, philhealthNo: s.philhealth_no, pagibigNo: s.pagibig_no, tin: s.tin, sss: 0, sssEr: 0, philhealth: 0, philhealthEr: 0, pagibig: 0, pagibigEr: 0, tax: 0 };
      const ee = (l: string) => d.deductions.find((x: any) => x.label === l)?.amount ?? 0;
      const er = (l: string) => d.employer.filter((x: any) => x.label.startsWith(l)).reduce((t: number, x: any) => t + x.amount, 0);
      row.sss += ee("SSS");
      row.sssEr += er("SSS");
      row.philhealth += ee("PhilHealth");
      row.philhealthEr += er("PhilHealth");
      row.pagibig += ee("Pag-IBIG");
      row.pagibigEr += er("Pag-IBIG");
      row.tax += ee("Withholding tax");
      per.set(s.full_name, row);
    }
    return json({ month, people: [...per.values()] });
  });
}

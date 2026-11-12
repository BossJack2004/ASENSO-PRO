/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { sss, sssMsc, philhealth, pagibig, withholdingTax, dtrDay, computePayslip, thirteenthMonth, dateRange } from "../src/payroll.ts";

const P = (x: number) => Math.round(x * 100);

test("SSS salary credit brackets and shares", () => {
  assert.equal(sssMsc(P(4000)), P(5000));
  assert.equal(sssMsc(P(5249.99)), P(5000));
  assert.equal(sssMsc(P(5250)), P(5500));
  assert.equal(sssMsc(P(20000)), P(20000));
  assert.equal(sssMsc(P(80000)), P(35000));
  const s = sss(P(20000));
  assert.equal(s.employee, P(1000));
  assert.equal(s.employer, P(2000));
  assert.equal(s.ec, P(30));
  assert.equal(sss(P(35000)).employee, P(1750));
});

test("PhilHealth floor, ceiling and split", () => {
  assert.deepEqual(philhealth(P(8000)), { employee: P(250), employer: P(250) });
  assert.deepEqual(philhealth(P(20000)), { employee: P(500), employer: P(500) });
  assert.deepEqual(philhealth(P(150000)), { employee: P(2500), employer: P(2500) });
});

test("Pag-IBIG caps at 200 each", () => {
  assert.deepEqual(pagibig(P(20000)), { employee: P(200), employer: P(200) });
  assert.deepEqual(pagibig(P(1500)), { employee: P(15), employer: P(30) });
});

test("withholding tax follows the TRAIN table", () => {
  assert.equal(withholdingTax(P(20833), "monthly"), 0);
  assert.equal(withholdingTax(P(30000), "monthly"), P(1375.05));
  assert.equal(withholdingTax(P(50000), "monthly"), P(5208.4));
  assert.equal(withholdingTax(P(10000), "semi_monthly"), 0);
  assert.equal(withholdingTax(P(20000), "semi_monthly"), P(1604.1));
});

test("daily time record: late, undertime, overtime, night", () => {
  const plan = { start: "08:00", end: "17:00", breakMin: 60 };
  const d = dtrDay("2026-11-10", "2026-11-10T08:12:00+08:00", "2026-11-10T18:00:00+08:00", plan, 5);
  assert.equal(d.lateMin, 12);
  assert.equal(d.overtimeMin, 60);
  assert.equal(d.workedMin, 468);
  const g = dtrDay("2026-11-10", "2026-11-10T08:04:00+08:00", "2026-11-10T16:30:00+08:00", plan, 5);
  assert.equal(g.lateMin, 0, "inside the grace period");
  assert.equal(g.undertimeMin, 30);
  const n = dtrDay("2026-11-10", "2026-11-10T20:00:00+08:00", "2026-11-11T05:00:00+08:00", { start: "20:00", end: "05:00", breakMin: 60 });
  assert.equal(n.nightMin, 7 * 60);
  assert.equal(n.workedMin, 8 * 60);
  assert.equal(dtrDay("2026-11-10", "2026-11-10T08:00:00+08:00", null, plan).workedMin, 0, "still clocked in");
});

test("payslip for a daily-rated cashier, semi-monthly", () => {
  const p = computePayslip({
    rateType: "daily", rate: P(695), schedule: "semi_monthly",
    daysWorked: 11, daysAbsent: 0, paidLeaveDays: 1, regularHolidaysUnworked: 0, regularHolidaysWorked: 1, specialDaysWorked: 0,
    lateMin: 30, undertimeMin: 0, overtimeMin: 120, nightMin: 0, loanDeductions: P(500),
  });
  // 12 days + 1 leave = 13 x 695 = 9,035; late 30 min = 43.44
  assert.equal(p.basicPay, P(9035) - P(43.44));
  assert.ok(p.earnings.some((l) => l.label.startsWith("Regular holiday premium") && l.amount === P(695)));
  assert.ok(p.earnings.some((l) => l.label.startsWith("Overtime") && l.amount === P(217.19)));
  assert.equal(p.deductions.find((l) => l.label === "Cash advance")?.amount, P(500));
  assert.equal(p.deductions.find((l) => l.label === "Withholding tax"), undefined, "below the taxable line");
  assert.equal(p.net, p.gross - p.totalDeductions);
});

test("payslip for a monthly-rated manager with an absence", () => {
  const p = computePayslip({ rateType: "monthly", rate: P(40000), schedule: "semi_monthly", daysWorked: 10, daysAbsent: 1, paidLeaveDays: 0, regularHolidaysUnworked: 0, regularHolidaysWorked: 0, specialDaysWorked: 0, lateMin: 0, undertimeMin: 0, overtimeMin: 0, nightMin: 0 });
  assert.equal(p.dailyRate, P(1839.08));
  assert.equal(p.basicPay, P(20000) - P(1839.08));
  assert.ok(p.totalDeductions > 0);
  assert.ok(p.deductions.some((l) => l.label === "Withholding tax"));
});

test("13th month and date helpers", () => {
  assert.equal(thirteenthMonth(P(120000)), P(10000));
  assert.deepEqual(dateRange("2026-02-27", "2026-03-02"), ["2026-02-27", "2026-02-28", "2026-03-01", "2026-03-02"]);
});

test("hourly staff are paid for the hours they worked, with OT at 125%", () => {
  const s = computePayslip({ rateType: "hourly", rate: 8000, hoursPerDay: 8, regularMin: 80 * 60, schedule: "semi_monthly", daysWorked: 10, daysAbsent: 0, paidLeaveDays: 1, regularHolidaysUnworked: 0, regularHolidaysWorked: 0, specialDaysWorked: 0, lateMin: 30, undertimeMin: 0, overtimeMin: 120, nightMin: 0, skipContributions: true });
  assert.equal(s.dailyRate, 64000);
  assert.equal(s.hourlyRate, 8000);
  // 80 h x 80 + 1 leave day x 640 + 2 h OT x 80 x 1.25 = 6400 + 640 + 200
  assert.equal(s.gross, 640000 + 64000 + 20000);
  assert.ok(!s.earnings.some((l) => l.label.startsWith("Late")));
});

test("a shorter working day changes the hourly value of a daily rate", () => {
  const s = computePayslip({ rateType: "daily", rate: 60000, hoursPerDay: 6, schedule: "semi_monthly", daysWorked: 1, daysAbsent: 0, paidLeaveDays: 0, regularHolidaysUnworked: 0, regularHolidaysWorked: 0, specialDaysWorked: 0, lateMin: 0, undertimeMin: 0, overtimeMin: 60, nightMin: 0, skipContributions: true });
  assert.equal(s.hourlyRate, 10000);
});

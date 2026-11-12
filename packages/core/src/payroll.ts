/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

/**
 * Philippine payroll rules for AsensoPro.
 *
 * Every amount is integer centavos. Rates follow the schedules in force for
 * 2026: SSS 15% of the monthly salary credit (5% employee, 10% employer,
 * MSC 5,000 to 35,000), PhilHealth 5% of basic pay (floor 10,000, ceiling
 * 100,000, split evenly), Pag-IBIG 2% each on up to 10,000, and the TRAIN
 * withholding tax table in force since 1 January 2023.
 *
 * When a government table changes, update the constants here and the tests
 * in test/payroll.test.ts. Nothing else computes these numbers.
 */
import { roundCentavos, type Centavos } from "./money.js";

export type PaySchedule = "semi_monthly" | "monthly" | "weekly";
export type RateType = "hourly" | "daily" | "monthly";

export const PERIODS_PER_MONTH: Record<PaySchedule, number> = { semi_monthly: 2, monthly: 1, weekly: 4 };

const P = (pesos: number) => Math.round(pesos * 100);

// ---------------------------------------------------------------------------
// Government contributions (monthly amounts)
// ---------------------------------------------------------------------------

export interface Contribution {
  employee: Centavos;
  employer: Centavos;
}

/** SSS monthly salary credit for a monthly compensation. */
export function sssMsc(monthlyComp: Centavos): Centavos {
  if (monthlyComp < P(5250)) return P(5000);
  const steps = Math.floor((monthlyComp - P(4750)) / P(500));
  return Math.min(P(35000), P(5000) + steps * P(500));
}

/** SSS: 15% of MSC. Employer also pays EC: 10 below an MSC of 15,000, 30 from there. */
export function sss(monthlyComp: Centavos): Contribution & { ec: Centavos; msc: Centavos } {
  const msc = sssMsc(monthlyComp);
  return { msc, employee: roundCentavos(msc * 0.05), employer: roundCentavos(msc * 0.1), ec: msc < P(15000) ? P(10) : P(30) };
}

/** PhilHealth: 5% of monthly basic salary, between 10,000 and 100,000, split evenly. */
export function philhealth(monthlyBasic: Centavos): Contribution {
  const base = Math.min(P(100000), Math.max(P(10000), monthlyBasic));
  const total = roundCentavos(base * 0.05);
  const employee = Math.floor(total / 2);
  return { employee, employer: total - employee };
}

/** Pag-IBIG: on up to 10,000. Employee pays 1% at 1,500 and below, 2% above. Employer pays 2%. */
export function pagibig(monthlyComp: Centavos): Contribution {
  const base = Math.min(P(10000), monthlyComp);
  return { employee: roundCentavos(base * (monthlyComp <= P(1500) ? 0.01 : 0.02)), employer: roundCentavos(base * 0.02) };
}

// ---------------------------------------------------------------------------
// Withholding tax on compensation (TRAIN table from 2023)
// ---------------------------------------------------------------------------

/** [over, base tax, rate on the excess] per pay schedule. */
const TAX_TABLE: Record<PaySchedule, [number, number, number][]> = {
  monthly: [[0, 0, 0], [20833, 0, 0.15], [33333, 1875, 0.2], [66667, 8541.8, 0.25], [166667, 33541.8, 0.3], [666667, 183541.8, 0.35]],
  semi_monthly: [[0, 0, 0], [10417, 0, 0.15], [16667, 937.5, 0.2], [33333, 4270.7, 0.25], [83333, 16770.7, 0.3], [333333, 91770.7, 0.35]],
  weekly: [[0, 0, 0], [4808, 0, 0.15], [7692, 432.6, 0.2], [15385, 1971.2, 0.25], [38462, 7740.45, 0.3], [153846, 42355.65, 0.35]],
};

/** Tax withheld for one pay period, from taxable compensation for that period. */
export function withholdingTax(taxable: Centavos, schedule: PaySchedule): Centavos {
  if (taxable <= 0) return 0;
  const rows = TAX_TABLE[schedule];
  let row = rows[0];
  for (const r of rows) if (taxable > P(r[0])) row = r;
  if (row[2] === 0) return 0;
  return roundCentavos(P(row[1]) + (taxable - P(row[0])) * row[2]);
}

// ---------------------------------------------------------------------------
// Daily time record
// ---------------------------------------------------------------------------

export interface ShiftPlan {
  /** "08:00" in Manila time. */
  start: string;
  /** "17:00"; an end before the start means the shift ends the next day. */
  end: string;
  breakMin: number;
}

export interface DtrDay {
  workedMin: number;
  lateMin: number;
  undertimeMin: number;
  /** Minutes worked past the scheduled end. Paid only when a manager approves them. */
  overtimeMin: number;
  /** Minutes between 10 PM and 6 AM. */
  nightMin: number;
}

const hm = (s: string) => {
  const [h, m] = s.split(":").map(Number);
  return h * 60 + m;
};
/** Minutes since Manila midnight of `date` (YYYY-MM-DD) for an ISO timestamp. */
export function manilaMinutes(iso: string, date: string): number {
  return Math.round((Date.parse(iso) - Date.parse(`${date}T00:00:00+08:00`)) / 60000);
}

/**
 * Works out one day from the time in and time out. Without a schedule the day
 * counts what was worked, minus a one-hour break past five hours.
 */
export function dtrDay(date: string, timeIn: string, timeOut: string | null, plan: ShiftPlan | null, graceMin = 0): DtrDay {
  const zero = { workedMin: 0, lateMin: 0, undertimeMin: 0, overtimeMin: 0, nightMin: 0 };
  if (!timeOut) return zero;
  const a = manilaMinutes(timeIn, date);
  const b = manilaMinutes(timeOut, date);
  if (b <= a) return zero;
  let night = 0;
  for (let t = a; t < b; t++) {
    const m = ((t % 1440) + 1440) % 1440;
    if (m >= 22 * 60 || m < 6 * 60) night++;
  }
  if (!plan) {
    const span = b - a;
    return { ...zero, workedMin: span > 300 ? span - 60 : span, nightMin: night };
  }
  const s = hm(plan.start);
  let e = hm(plan.end);
  if (e <= s) e += 1440;
  const late = Math.max(0, a - s);
  const lateMin = late > graceMin ? late : 0;
  const undertimeMin = Math.max(0, e - b);
  const overtimeMin = Math.max(0, b - e);
  const scheduled = e - s - plan.breakMin;
  const workedMin = Math.max(0, Math.min(b, e) - Math.max(a, s) - plan.breakMin);
  return { workedMin: Math.min(workedMin, scheduled), lateMin, undertimeMin, overtimeMin, nightMin: night };
}

// ---------------------------------------------------------------------------
// Payslip
// ---------------------------------------------------------------------------

export interface PayInput {
  rateType: RateType;
  /** Hourly rate, daily rate, or monthly salary, depending on rateType. */
  rate: Centavos;
  /** Paid hours in one working day. Turns an hourly rate into a daily rate and back. Default 8. */
  hoursPerDay?: number;
  /** Hourly-rated staff: regular minutes worked, overtime not included. */
  regularMin?: number;
  schedule: PaySchedule;
  /** Working days in a year, used to turn a monthly salary into a daily rate. 261 for five days a week, 313 for six. */
  daysPerYear?: number;
  /** Days with time in and out on ordinary working days. */
  daysWorked: number;
  /** Scheduled working days with no attendance and no paid leave (monthly-rated staff lose these). */
  daysAbsent: number;
  paidLeaveDays: number;
  /** Regular holidays not worked: paid 100% for daily-rated staff when present the day before. */
  regularHolidaysUnworked: number;
  /** Regular holidays worked: 200% of the daily rate. */
  regularHolidaysWorked: number;
  /** Special non-working days worked: 130% of the daily rate. */
  specialDaysWorked: number;
  lateMin: number;
  undertimeMin: number;
  /** Approved overtime on ordinary days: 125% of the hourly rate. */
  overtimeMin: number;
  /** Night shift differential: 10% of the hourly rate. */
  nightMin: number;
  /** Non-taxable allowances for the period. */
  allowances?: Centavos;
  /** Other taxable pay (commission, incentives). */
  otherPay?: Centavos;
  /** Cash advance and loan payments taken this period. */
  loanDeductions?: Centavos;
  otherDeductions?: Centavos;
  /** Turn off government contributions for this period (for example the first cutoff for monthly remitters). */
  skipContributions?: boolean;
}

export interface PayLine {
  label: string;
  amount: Centavos;
}

export interface Payslip {
  dailyRate: Centavos;
  hourlyRate: Centavos;
  earnings: PayLine[];
  deductions: PayLine[];
  employer: PayLine[];
  basicPay: Centavos;
  gross: Centavos;
  taxable: Centavos;
  totalDeductions: Centavos;
  net: Centavos;
}

export function dailyRateOf(rateType: RateType, rate: Centavos, daysPerYear = 261, hoursPerDay = 8): Centavos {
  if (rateType === "hourly") return roundCentavos(rate * hoursPerDay);
  return rateType === "daily" ? rate : roundCentavos((rate * 12) / daysPerYear);
}

/** Monthly basic used for contributions. Daily-rated staff use the daily rate times days in a year over 12. */
export function monthlyBasicOf(rateType: RateType, rate: Centavos, daysPerYear = 261, hoursPerDay = 8): Centavos {
  if (rateType === "monthly") return rate;
  return roundCentavos((dailyRateOf(rateType, rate, daysPerYear, hoursPerDay) * daysPerYear) / 12);
}

export function computePayslip(i: PayInput): Payslip {
  const dpy = i.daysPerYear ?? 261;
  const hpd = i.hoursPerDay && i.hoursPerDay > 0 ? i.hoursPerDay : 8;
  const daily = dailyRateOf(i.rateType, i.rate, dpy, hpd);
  const hourly = i.rateType === "hourly" ? i.rate : daily / hpd;
  const perMin = hourly / 60;
  const ppm = PERIODS_PER_MONTH[i.schedule];

  const earnings: PayLine[] = [];
  let basic: Centavos;
  if (i.rateType === "monthly") {
    basic = roundCentavos(i.rate / ppm) - roundCentavos(i.daysAbsent * daily);
    earnings.push({ label: "Basic pay", amount: roundCentavos(i.rate / ppm) });
    if (i.daysAbsent) earnings.push({ label: `Absences (${i.daysAbsent} day${i.daysAbsent === 1 ? "" : "s"})`, amount: -roundCentavos(i.daysAbsent * daily) });
  } else if (i.rateType === "hourly") {
    // Paid for the hours actually worked, so late and undertime are already out.
    const min = Math.max(0, i.regularMin ?? 0);
    basic = roundCentavos(min * perMin);
    earnings.push({ label: `Basic pay (${(min / 60).toFixed(2)} h at ${(i.rate / 100).toFixed(2)}/h)`, amount: basic });
    if (i.paidLeaveDays) {
      const v = roundCentavos(i.paidLeaveDays * daily);
      basic += v;
      earnings.push({ label: `Paid leave (${i.paidLeaveDays} day${i.paidLeaveDays === 1 ? "" : "s"} of ${hpd} h)`, amount: v });
    }
    if (i.regularHolidaysUnworked) {
      const v = roundCentavos(i.regularHolidaysUnworked * daily);
      basic += v;
      earnings.push({ label: "Regular holiday pay", amount: v });
    }
  } else {
    const days = i.daysWorked + i.regularHolidaysWorked + i.specialDaysWorked;
    basic = roundCentavos(days * daily);
    earnings.push({ label: `Basic pay (${days} day${days === 1 ? "" : "s"})`, amount: basic });
    if (i.paidLeaveDays) {
      const v = roundCentavos(i.paidLeaveDays * daily);
      basic += v;
      earnings.push({ label: `Paid leave (${i.paidLeaveDays} day${i.paidLeaveDays === 1 ? "" : "s"})`, amount: v });
    }
    if (i.regularHolidaysUnworked) {
      const v = roundCentavos(i.regularHolidaysUnworked * daily);
      basic += v;
      earnings.push({ label: "Regular holiday pay", amount: v });
    }
  }
  const lateUnder = i.rateType === "hourly" ? 0 : roundCentavos((i.lateMin + i.undertimeMin) * perMin);
  if (lateUnder) earnings.push({ label: `Late and undertime (${i.lateMin + i.undertimeMin} min)`, amount: -lateUnder });
  basic = Math.max(0, basic - lateUnder);

  const premiums: PayLine[] = [];
  if (i.regularHolidaysWorked) premiums.push({ label: "Regular holiday premium (100%)", amount: roundCentavos(i.regularHolidaysWorked * daily) });
  if (i.specialDaysWorked) premiums.push({ label: "Special day premium (30%)", amount: roundCentavos(i.specialDaysWorked * daily * 0.3) });
  if (i.overtimeMin) premiums.push({ label: `Overtime (${(i.overtimeMin / 60).toFixed(2)} h at 125%)`, amount: roundCentavos(i.overtimeMin * perMin * 1.25) });
  if (i.nightMin) premiums.push({ label: `Night differential (${(i.nightMin / 60).toFixed(2)} h at 10%)`, amount: roundCentavos(i.nightMin * perMin * 0.1) });
  if (i.otherPay) premiums.push({ label: "Other pay", amount: i.otherPay });
  earnings.push(...premiums);
  const taxablePay = basic + premiums.reduce((s, l) => s + l.amount, 0);
  if (i.allowances) earnings.push({ label: "Allowances (non-taxable)", amount: i.allowances });
  const gross = taxablePay + (i.allowances ?? 0);

  const deductions: PayLine[] = [];
  const employer: PayLine[] = [];
  let govEe = 0;
  if (!i.skipContributions) {
    const mb = monthlyBasicOf(i.rateType, i.rate, dpy, hpd);
    const s = sss(mb);
    const ph = philhealth(mb);
    const pi = pagibig(mb);
    const per = (x: number) => roundCentavos(x / ppm);
    deductions.push({ label: "SSS", amount: per(s.employee) }, { label: "PhilHealth", amount: per(ph.employee) }, { label: "Pag-IBIG", amount: per(pi.employee) });
    employer.push({ label: "SSS", amount: per(s.employer) }, { label: "SSS EC", amount: per(s.ec) }, { label: "PhilHealth", amount: per(ph.employer) }, { label: "Pag-IBIG", amount: per(pi.employer) });
    govEe = deductions.reduce((x, l) => x + l.amount, 0);
  }
  const taxable = Math.max(0, taxablePay - govEe);
  const tax = withholdingTax(taxable, i.schedule);
  if (tax) deductions.push({ label: "Withholding tax", amount: tax });
  if (i.loanDeductions) deductions.push({ label: "Cash advance", amount: i.loanDeductions });
  if (i.otherDeductions) deductions.push({ label: "Other deductions", amount: i.otherDeductions });
  const totalDeductions = deductions.reduce((x, l) => x + l.amount, 0);
  return { dailyRate: daily, hourlyRate: roundCentavos(hourly), earnings, deductions, employer, basicPay: basic, gross, taxable, totalDeductions, net: gross - totalDeductions };
}

/** 13th month pay: total basic pay earned in the calendar year divided by 12. */
export function thirteenthMonth(basicPaidInYear: Centavos): Centavos {
  return roundCentavos(basicPaidInYear / 12);
}

/** Days between two YYYY-MM-DD dates, both included. */
export function daysInclusive(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;
}

/** Every YYYY-MM-DD from `from` to `to`, both included. */
export function dateRange(from: string, to: string): string[] {
  const out: string[] = [];
  for (let t = Date.parse(`${from}T00:00:00Z`); t <= Date.parse(`${to}T00:00:00Z`); t += 86_400_000) out.push(new Date(t).toISOString().slice(0, 10));
  return out;
}

/** The leave types every new business starts with. Service incentive leave is the 5 days the Labor Code requires after a year of service. */
export const DEFAULT_LEAVE_TYPES = [
  { code: "sil", name: "Service incentive leave", paid: true, daysPerYear: 5 },
  { code: "sick", name: "Sick leave", paid: true, daysPerYear: 5 },
  { code: "vacation", name: "Vacation leave", paid: true, daysPerYear: 5 },
  { code: "emergency", name: "Emergency leave", paid: false, daysPerYear: 3 },
  { code: "unpaid", name: "Leave without pay", paid: false, daysPerYear: 0 },
] as const;

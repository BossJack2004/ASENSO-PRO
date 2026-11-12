/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

/**
 * AsensoPro plans, add-ons and the price of any combination. Amounts are
 * centavos. The free trial unlocks everything; after it, a business keeps the
 * features its plan includes, plus any add-ons it buys.
 */
import { MODULES } from "./modules.js";

export type PlanCode = "libre" | "tindahan" | "negosyo" | "asenso" | "pro" | "custom";
export type Period = "monthly" | "yearly";
export type AddonCode = "users5" | "device" | "branch" | "payroll";

export interface PlanDef {
  code: PlanCode;
  name: string;
  /** Who it is for, in one line. */
  forWho: string;
  /** Kinds of business this plan fits, shown on pricing and in the dashboard. */
  bestFor: string[];
  /** What it adds, in plain words. The first line says what it builds on. */
  highlights: string[];
  monthly: number;
  branches: number;
  devices: number;
  /** null means unlimited. */
  users: number | null;
  /** Features (module IDs) the plan includes. */
  modules: string[];
  /** Days of sales history visible. null means all. */
  historyDays: number | null;
}

/** Business tools that every kind of business can switch on. */
export const TOOL_MODULES = [
  { id: "staff_hr", label: "Staff schedules and attendance", description: "Shifts, time in and out, DTR, leave" },
  { id: "payroll", label: "Payroll", description: "Payslips with SSS, PhilHealth, Pag-IBIG and tax, 13th month" },
  { id: "expenses", label: "Expenses", description: "Track what you spend, with receipts" },
  { id: "reports_pro", label: "Owner dashboard", description: "Live sales, profit, busiest hours, best sellers" },
  { id: "taxes", label: "Taxes", description: "Percentage tax or VAT, income tax estimate, BIR deadlines" },
  { id: "price_calculator", label: "Price calculator", description: "Price from cost, with VAT and delivery app fees" },
  { id: "own_brand", label: "Your own brand", description: "Your logo, colors and staff login link" },
] as const;
export const TOOL_IDS: string[] = TOOL_MODULES.map((t) => t.id);

const SELLING = ["barcode", "variants", "modifiers", "combos", "bulk_pricing", "credit", "daily_prices", "job_orders", "container_deposits", "memberships", "quotations", "event_bookings"];
const SERVICE = ["digital_menu", "split_bill", "tables", "kitchen_tickets", "order_queue", "pickup_numbers", "recipes", "appointments", "batches", "expiry", "rooms"];
const GROWTH = ["purchasing", "transfers", "delivery"];
const ALL_MODULES = [...MODULES.map((m) => m.id), ...TOOL_IDS];

export const PLANS: PlanDef[] = [
  {
    code: "libre", name: "Libre", forWho: "Starting out, one seller or freelancer",
    bestFor: ["New sari-sari store", "Market stall with one seller", "Home sellers and new freelancers"],
    highlights: ["Point of sale & invoices with BIR-ready receipts", "Products, services, barcodes and sizes", "Basic stock count", "30 days of sales history"], monthly: 0, branches: 1, devices: 1, users: 1, modules: ["barcode", "variants"], historyDays: 30
  },
  {
    code: "tindahan", name: "Tindahan", forWho: "Solo freelancer or small store with 1–2 helpers",
    bestFor: ["Freelancers: devs, creatives, VAs, photographers", "Sari-sari, minimart, grocery", "Wet market: meat, fish, gulay, rice, eggs", "Water refilling and LPG", "Laundry, repair and printing shop", "Hardware with one branch", "Ukay-ukay"],
    highlights: ["Everything in Libre", "Proposals, projects, retainers & unpaid invoices", "Palista (utang) with limits and reminders", "Today's prices, sell by kilo or peso amount, scale", "BIR 8% & 2307 tax tracker, expenses & rate calculator"], monthly: 19900, branches: 1, devices: 2, users: 3, modules: [...SELLING, "expenses", "reports_pro", "taxes", "price_calculator"], historyDays: null
  },
  {
    code: "negosyo", name: "Negosyo", forWho: "Consultants, studios, cafes & salons with bookings",
    bestFor: ["Consultants, coaches & creative studios with calls", "Carinderia, cafe, restaurant, bar", "Fast food, kiosk, bakery", "Salon, barbershop, spa", "Gym or studio with staff", "Pharmacy and clinic", "Hotel, inn or resort (one property)"],
    highlights: ["Everything in Tindahan", "Client & patient appointment calendar", "Digital menu with QR ordering", "Tables, kitchen screen, recipes", "Rooms, batches & expiry, staff schedules"], monthly: 49900, branches: 1, devices: 3, users: 10, modules: [...SELLING, ...SERVICE, "expenses", "reports_pro", "taxes", "price_calculator", "staff_hr"], historyDays: null
  },
  {
    code: "asenso", name: "Asenso", forWho: "Growing business, up to 3 branches",
    bestFor: ["Any business with 2 or 3 branches", "Construction supply with deliveries", "Grocery buying from suppliers", "Restaurants & agencies with payroll staff"],
    highlights: ["Everything in Negosyo", "Payroll with SSS, PhilHealth, Pag-IBIG, tax", "Supplier orders, branch transfers, deliveries", "Custom workspace branding & staff login domain"], monthly: 99900, branches: 3, devices: 10, users: 30, modules: [...SELLING, ...SERVICE, ...GROWTH, ...TOOL_IDS], historyDays: null
  },
  {
    code: "pro", name: "Pro", forWho: "Many branches",
    bestFor: ["Chains and franchises up to 10 branches", "Restaurants on GrabFood and foodpanda"],
    highlights: ["Everything in Asenso", "GrabFood and foodpanda order inbox", "Unlimited users", "Priority support"], monthly: 199900, branches: 10, devices: 30, users: null, modules: ALL_MODULES, historyDays: null
  },
];
export const PLAN_BY_CODE = Object.fromEntries(PLANS.map((p) => [p.code, p])) as Record<Exclude<PlanCode, "custom">, PlanDef>;
export const PAID_ORDER: PlanCode[] = ["libre", "tindahan", "negosyo", "asenso", "pro"];

export interface AddonDef {
  code: AddonCode;
  label: string;
  monthly: number;
  /** What one unit adds. */
  adds: { users?: number; devices?: number; branches?: number; modules?: string[] };
  /** Plans it can be bought on. */
  plans: PlanCode[];
}
export const ADDONS: AddonDef[] = [
  { code: "users5", label: "5 more users", monthly: 7900, adds: { users: 5 }, plans: ["tindahan", "negosyo", "asenso"] },
  { code: "device", label: "1 more device", monthly: 9900, adds: { devices: 1 }, plans: ["tindahan", "negosyo", "asenso", "pro"] },
  { code: "branch", label: "1 more branch, with a device", monthly: 19900, adds: { branches: 1, devices: 1 }, plans: ["tindahan", "negosyo", "asenso", "pro"] },
  { code: "payroll", label: "Payroll", monthly: 14900, adds: { modules: ["payroll", "staff_hr"] }, plans: ["tindahan", "negosyo"] },
];
export const ADDON_BY_CODE = Object.fromEntries(ADDONS.map((a) => [a.code, a])) as Record<AddonCode, AddonDef>;

export type Addons = Partial<Record<AddonCode, number>>;

/** Yearly is 10 months: two months free. */
export const periodPrice = (monthly: number, period: Period) => (period === "yearly" ? monthly * 10 : monthly);

export interface Limits {
  branches: number;
  devices: number;
  users: number | null;
  modules: string[];
}

export function limitsFor(plan: PlanCode, addons: Addons = {}): Limits {
  if (plan === "custom") return { branches: 999, devices: 9999, users: null, modules: ALL_MODULES };
  const p = PLAN_BY_CODE[plan];
  const l: Limits = { branches: p.branches, devices: p.devices, users: p.users, modules: [...p.modules] };
  for (const [code, qty] of Object.entries(addons) as [AddonCode, number][]) {
    const a = ADDON_BY_CODE[code];
    if (!a || !qty || qty < 0) continue;
    l.branches += (a.adds.branches ?? 0) * qty;
    l.devices += (a.adds.devices ?? 0) * qty;
    if (l.users !== null && a.adds.users) l.users += a.adds.users * qty;
    for (const m of a.adds.modules ?? []) if (!l.modules.includes(m)) l.modules.push(m);
  }
  return l;
}

export interface QuoteLine {
  label: string;
  qty: number;
  amount: number;
}
export interface Quote {
  plan: PlanCode;
  period: Period;
  addons: Addons;
  lines: QuoteLine[];
  total: number;
  limits: Limits;
}

export function quote(plan: Exclude<PlanCode, "custom">, period: Period, addons: Addons = {}): Quote {
  const p = PLAN_BY_CODE[plan];
  const lines: QuoteLine[] = [{ label: `${p.name} plan`, qty: 1, amount: periodPrice(p.monthly, period) }];
  const clean: Addons = {};
  for (const a of ADDONS) {
    const qty = Math.max(0, Math.floor(addons[a.code] ?? 0));
    if (!qty) continue;
    if (!a.plans.includes(plan)) throw new Error(`${a.label} is not sold with the ${p.name} plan`);
    if (a.code === "payroll" && qty > 1) throw new Error("payroll is one add-on per business");
    clean[a.code] = qty;
    lines.push({ label: a.label, qty, amount: periodPrice(a.monthly, period) * qty });
  }
  return { plan, period, addons: clean, lines, total: lines.reduce((s, l) => s + l.amount, 0), limits: limitsFor(plan, clean) };
}

export interface Needs {
  users: number;
  devices: number;
  branches: number;
  modules: string[];
}

/** Add-ons a plan needs to cover these needs, or null if add-ons cannot cover them. */
export function addonsToFit(plan: Exclude<PlanCode, "custom">, n: Needs): Addons | null {
  const p = PLAN_BY_CODE[plan];
  const ok = (code: AddonCode) => ADDON_BY_CODE[code].plans.includes(plan);
  const out: Addons = {};
  const extraBranches = Math.max(0, n.branches - p.branches);
  if (extraBranches) { if (!ok("branch")) return null; out.branch = extraBranches; }
  const devicesHave = p.devices + extraBranches;
  const extraDevices = Math.max(0, n.devices - devicesHave);
  if (extraDevices) { if (!ok("device")) return null; out.device = extraDevices; }
  if (p.users !== null && n.users > p.users) { if (!ok("users5")) return null; out.users5 = Math.ceil((n.users - p.users) / 5); }
  const missing = n.modules.filter((m) => !p.modules.includes(m));
  if (missing.length) {
    if (missing.every((m) => m === "payroll" || m === "staff_hr") && ok("payroll")) out.payroll = 1;
    else return null;
  }
  return out;
}

/** The cheapest plan plus add-ons that covers the needs. */
export function cheapestFit(n: Needs, period: Period = "monthly"): Quote | null {
  let best: Quote | null = null;
  for (const code of PAID_ORDER as Exclude<PlanCode, "custom">[]) {
    const add = addonsToFit(code, n);
    if (!add) continue;
    const q = quote(code, period, add);
    if (!best || q.total < best.total) best = q;
  }
  return best;
}

/** What part of a period price is left to pay when changing mid-period. */
export function prorate(amount: number, from: Date, until: Date, periodDays: number): number {
  const days = Math.max(0, Math.ceil((until.getTime() - from.getTime()) / 86_400_000));
  return Math.round((amount * Math.min(days, periodDays)) / periodDays);
}

/** Which plan first includes a module, for "Kasama sa Asenso plan" hints. */
export function firstPlanWith(module: string): PlanDef | undefined {
  return PLANS.find((p) => p.modules.includes(module));
}

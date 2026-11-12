/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

/**
 * Features Precodes can switch on or off per business in the Business
 * Builder. A module may add a tablet tab and web pages; the API refuses
 * calls to a module the business does not have.
 */
export type ModuleGroup = "Selling" | "Food service" | "Bookings and services" | "Stock" | "Health" | "Stay" | "Channels";

export interface ModuleDef {
  id: string;
  label: string;
  description: string;
  group: ModuleGroup;
  /** Tablet tab this module adds, if any. */
  tab?: TabId;
}

export type TabId = "tables" | "sell" | "orders" | "bookings" | "jobs" | "quotes" | "events" | "members" | "deposits" | "rooms" | "sales" | "shift" | "products" | "stock" | "expiry" | "reports" | "settings";

export const MODULES: ModuleDef[] = [
  { id: "barcode", label: "Barcode scanning", description: "Scan to sell and to receive deliveries", group: "Selling" },
  { id: "variants", label: "Sizes and variants", description: "Small, medium, large; colors; models", group: "Selling" },
  { id: "modifiers", label: "Add-ons", description: "Extra shot, less sugar, extra rice", group: "Selling" },
  { id: "combos", label: "Combo meals", description: "Bundles sold at one price", group: "Selling" },
  { id: "bulk_pricing", label: "Wholesale pricing", description: "Lower price by quantity", group: "Selling" },
  { id: "credit", label: "Palista (credit)", description: "Suki buy now, pay later: limits, balances, payments, reminders", group: "Selling" },
  { id: "daily_prices", label: "Today's prices", description: "Change many prices each morning in one screen", group: "Selling" },
  { id: "split_bill", label: "Split bill", description: "Each guest pays their own items", group: "Selling" },
  { id: "digital_menu", label: "Digital menu", description: "QR menu at the counter or on each table; customers order, pay at the cashier", group: "Food service", tab: "orders" },
  { id: "tables", label: "Tables", description: "Table map, open orders per table, transfers", group: "Food service", tab: "tables" },
  { id: "kitchen_tickets", label: "Kitchen screen", description: "Send orders to the kitchen with daily numbers", group: "Food service", tab: "orders" },
  { id: "order_queue", label: "Order queue", description: "Counter queue for cafes and kiosks", group: "Food service", tab: "orders" },
  { id: "pickup_numbers", label: "Pickup display", description: "Big ready numbers for customers", group: "Food service" },
  { id: "recipes", label: "Recipes", description: "Selling a drink deducts its ingredients", group: "Food service" },
  { id: "job_orders", label: "Job orders", description: "Laundry, repair, printing: claim stubs with QR, ready alerts, deposits", group: "Bookings and services", tab: "jobs" },
  { id: "quotations", label: "Quotations", description: "Quotes with QR the customer can accept online, then sell or schedule", group: "Selling", tab: "quotes" },
  { id: "event_bookings", label: "Event bookings", description: "Catering, function halls, cottages: dates, deposits, balance at pick-up", group: "Bookings and services", tab: "events" },
  { id: "memberships", label: "Memberships", description: "Monthly passes with QR, check-in, expiry reminders", group: "Bookings and services", tab: "members" },
  { id: "container_deposits", label: "Container deposits", description: "Gallons and tanks: deposit slips with QR, who holds how many, refunds", group: "Selling", tab: "deposits" },
  { id: "appointments", label: "Bookings", description: "Appointments by staff, no double booking, commissions", group: "Bookings and services", tab: "bookings" },
  { id: "purchasing", label: "Supplier orders", description: "Purchase orders and partial receiving", group: "Stock" },
  { id: "transfers", label: "Branch transfers", description: "Move stock between branches", group: "Stock" },
  { id: "delivery", label: "Deliveries", description: "Delivery as a service on the receipt", group: "Stock" },
  { id: "batches", label: "Batches", description: "Stock by lot, first to expire sells first", group: "Health", tab: "expiry" },
  { id: "expiry", label: "Expiry alerts", description: "Lists what expires in 30, 60, 90 days", group: "Health", tab: "expiry" },
  { id: "rooms", label: "Rooms and stays", description: "Room board, check-in, folio, check-out", group: "Stay", tab: "rooms" },
  { id: "delivery_platforms", label: "GrabFood and foodpanda", description: "Delivery orders in one inbox", group: "Channels" },
];

export const MODULE_BY_ID = Object.fromEntries(MODULES.map((m) => [m.id, m])) as Record<string, ModuleDef>;

/** Tablet tabs every business has, before any module. */
export const CORE_TABS: TabId[] = ["sell", "sales", "shift", "products", "stock", "reports", "settings"];

export const TAB_LABELS: Record<TabId, string> = {
  tables: "Tables",
  sell: "Sell",
  orders: "Orders",
  bookings: "Bookings",
  jobs: "Job orders",
  quotes: "Quotations",
  events: "Events",
  members: "Members",
  deposits: "Deposits",
  rooms: "Rooms",
  sales: "Sales",
  shift: "Shift",
  products: "Products",
  stock: "Stock",
  expiry: "Expiry",
  reports: "Reports",
  settings: "Settings",
};

/** Default order when nobody has arranged the tabs. */
const DEFAULT_ORDER: TabId[] = ["tables", "sell", "orders", "bookings", "jobs", "quotes", "events", "members", "deposits", "rooms", "sales", "shift", "products", "stock", "expiry", "reports", "settings"];

/** Tabs a business can show: core tabs plus tabs of enabled modules. */
export function availableTabs(modules: string[]): TabId[] {
  const set = new Set<TabId>(CORE_TABS);
  for (const m of modules) {
    const t = MODULE_BY_ID[m]?.tab;
    if (t) set.add(t);
  }
  return DEFAULT_ORDER.filter((t) => set.has(t));
}

/**
 * The tablet tabs in the order Precodes arranged them. Tabs whose module was
 * switched off drop out; Sell and Settings are always kept so nobody is
 * locked out of selling or of the settings screen.
 */
export function resolveTabs(modules: string[], layout: string[] | null | undefined): TabId[] {
  const avail = availableTabs(modules);
  if (!layout?.length) return avail;
  const out = layout.filter((t): t is TabId => (avail as string[]).includes(t));
  for (const must of ["sell", "settings"] as TabId[]) if (!out.includes(must)) out.push(must);
  return out;
}

/** White-label settings for one business. Colors are #RRGGBB. */
export interface Brand {
  displayName?: string;
  primary?: string;
  accent?: string;
  /** PNG or JPEG data URL, at most about 200 KB. */
  logo?: string;
}

export function validBrand(b: unknown): Brand {
  const o = (b ?? {}) as Record<string, unknown>;
  const hex = (v: unknown) => (typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v) ? v : undefined);
  const name = typeof o.displayName === "string" ? o.displayName.trim().slice(0, 60) : undefined;
  const logo = typeof o.logo === "string" && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(o.logo) && o.logo.length <= 280_000 ? o.logo : undefined;
  return { ...(name ? { displayName: name } : {}), ...(hex(o.primary) ? { primary: hex(o.primary) } : {}), ...(hex(o.accent) ? { accent: hex(o.accent) } : {}), ...(logo ? { logo } : {}) };
}

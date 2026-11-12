/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

import type { Permission } from "./permissions.js";

/**
 * What an owner can give a staff member, in plain words. Each card maps to
 * the permission codes the API checks. Cards whose module is off for the
 * business are not offered. Owner-only permissions are never on a card.
 */
export interface AccessCard {
  id: string;
  label: string;
  description: string;
  group: "Selling" | "Cash and shifts" | "Stock" | "Reports" | "Restaurant" | "Bookings" | "Hotel" | "Delivery" | "People";
  permissions: Permission[];
  /** Shown only when the business has one of these modules. */
  modules?: string[];
}

export const ACCESS_CARDS: AccessCard[] = [
  { id: "sell", label: "Sell", description: "Ring up sales, hold orders, see their own sales", group: "Selling", permissions: ["pos.sell", "pos.hold", "sales.view.own"] },
  { id: "discounts", label: "Give discounts", description: "SC/PWD and regular discounts within the limit", group: "Selling", permissions: ["pos.discount.apply"] },
  { id: "override", label: "Override prices", description: "Discounts above the limit and price changes", group: "Selling", permissions: ["pos.discount.override"] },
  { id: "refund_request", label: "Ask for refunds", description: "Start a refund for a manager to approve", group: "Selling", permissions: ["refunds.request"] },
  { id: "refund_approve", label: "Approve refunds and voids", description: "Finish refunds and void sales", group: "Selling", permissions: ["refunds.approve", "voids.approve"] },
  { id: "reprint", label: "Reprint receipts", description: "Print or share a past receipt again", group: "Selling", permissions: ["receipts.reprint"] },
  { id: "customers", label: "Customers", description: "Add customers and SC/PWD IDs, see their history", group: "Selling", permissions: ["customers.manage"] },
  { id: "shifts", label: "Open and close shifts", description: "Cash in, cash out, X-reading", group: "Cash and shifts", permissions: ["shifts.operate", "readings.x"] },
  { id: "shift_approve", label: "Approve shifts", description: "Check over and short, approve closed shifts", group: "Cash and shifts", permissions: ["shifts.approve"] },
  { id: "z_reading", label: "End-of-day Z-reading", description: "Close the day on a terminal", group: "Cash and shifts", permissions: ["readings.z"] },
  { id: "expenses", label: "Expenses", description: "Record and void expenses", group: "Cash and shifts", permissions: ["expenses.manage"] },
  { id: "stock_view", label: "See stock", description: "View products and stock on hand", group: "Stock", permissions: ["inventory.view", "products.view"] },
  { id: "stock_adjust", label: "Adjust stock", description: "Receive deliveries, count, record damaged or expired", group: "Stock", permissions: ["inventory.view", "products.view", "inventory.adjust"] },
  { id: "products", label: "Edit products", description: "Add products, change prices, photos, sizes and add-ons", group: "Stock", permissions: ["products.view", "products.manage"] },
  { id: "transfers", label: "Branch transfers", description: "Send and receive stock between branches", group: "Stock", permissions: ["inventory.transfer"], modules: ["transfers"] },
  { id: "purchasing", label: "Suppliers and orders", description: "Supplier list, purchase orders, receiving", group: "Stock", permissions: ["suppliers.manage", "purchases.manage"], modules: ["purchasing"] },
  { id: "reports", label: "Branch reports", description: "Sales reports and every sale in their branches", group: "Reports", permissions: ["reports.branch", "sales.view.branch"] },
  { id: "tables", label: "Serve tables", description: "Open orders on tables, move them, send to kitchen", group: "Restaurant", permissions: ["tables.serve"], modules: ["tables"] },
  { id: "tables_manage", label: "Set up tables", description: "Add, rename and remove tables", group: "Restaurant", permissions: ["tables.manage"], modules: ["tables"] },
  { id: "kitchen", label: "Kitchen screen", description: "See orders and mark them preparing, ready, served", group: "Restaurant", permissions: ["kitchen.view"], modules: ["kitchen_tickets", "order_queue", "tables"] },
  { id: "bookings", label: "Bookings", description: "Book, move and check out appointments", group: "Bookings", permissions: ["appointments.manage"], modules: ["appointments"] },
  { id: "front_desk", label: "Front desk", description: "Check guests in and out, add folio charges", group: "Hotel", permissions: ["stays.manage"], modules: ["rooms"] },
  { id: "rooms_manage", label: "Set up rooms", description: "Add rooms and change rates", group: "Hotel", permissions: ["rooms.manage"], modules: ["rooms"] },
  { id: "delivery_orders", label: "Delivery orders", description: "Accept and prepare GrabFood and foodpanda orders", group: "Delivery", permissions: ["integrations.orders"], modules: ["delivery_platforms"] },
  { id: "people", label: "Manage staff", description: "Schedules, attendance fixes, overtime and leave approvals for their branches", group: "People", permissions: ["people.manage"] },
  { id: "payroll", label: "Run payroll", description: "Salary rates, payroll runs, payslips and cash advances", group: "People", permissions: ["people.manage", "payroll.manage"] },
];

export function cardsFor(modules: string[]): AccessCard[] {
  return ACCESS_CARDS.filter((c) => !c.modules || c.modules.some((m) => modules.includes(m)));
}

/** A card is "on" when the person has every permission on it. */
export function cardsOn(cards: AccessCard[], permissions: Iterable<string>): string[] {
  const set = new Set(permissions);
  return cards.filter((c) => c.permissions.every((p) => set.has(p))).map((c) => c.id);
}

/** Ready-made sets for the common jobs. */
export const ACCESS_PRESETS: { id: string; label: string; cards: string[] }[] = [
  { id: "cashier", label: "Cashier", cards: ["sell", "discounts", "shifts", "customers", "tables", "kitchen", "bookings", "front_desk"] },
  { id: "cashier_stock", label: "Cashier who also handles stock", cards: ["sell", "discounts", "shifts", "customers", "stock_adjust", "tables", "kitchen", "bookings", "front_desk"] },
  { id: "supervisor", label: "Supervisor", cards: ["sell", "discounts", "override", "refund_request", "refund_approve", "reprint", "customers", "shifts", "shift_approve", "z_reading", "expenses", "stock_adjust", "products", "reports", "tables", "tables_manage", "kitchen", "bookings", "front_desk", "delivery_orders"] },
  { id: "stock_only", label: "Stock keeper", cards: ["stock_adjust", "products", "transfers", "purchasing"] },
  { id: "kitchen_only", label: "Kitchen staff", cards: ["kitchen"] },
];

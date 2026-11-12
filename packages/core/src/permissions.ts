/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

/**
 * Permission catalogue. The API checks these on every request; the apps use
 * the same list only to hide buttons. Hiding a button is not access control.
 */
export const PERMISSIONS = [
  "business.manage",
  "branches.manage",
  "employees.manage",
  "roles.manage",
  "products.view",
  "products.manage",
  "inventory.view",
  "inventory.adjust",
  "inventory.transfer",
  "suppliers.manage",
  "purchases.manage",
  "pos.sell",
  "pos.discount.apply",
  "pos.discount.override",
  "pos.hold",
  "sales.view.own",
  "sales.view.branch",
  "sales.view.all",
  "refunds.request",
  "refunds.approve",
  "voids.approve",
  "shifts.operate",
  "shifts.approve",
  "expenses.manage",
  "customers.manage",
  "reports.branch",
  "reports.financial",
  "readings.x",
  "readings.z",
  "receipts.reprint",
  "devices.manage",
  "subscriptions.manage",
  "integrations.manage",
  "integrations.orders",
  "audit.view",
  "backups.manage",
  "settings.manage",
  // Industry modules (migration 0005)
  "tables.manage",
  "tables.serve",
  "kitchen.view",
  "appointments.manage",
  "rooms.manage",
  "stays.manage",
  // People and payroll (migration 0010)
  "people.manage",
  "payroll.manage",
] as const;
export type Permission = (typeof PERMISSIONS)[number];

export const PROVIDER_PERMISSIONS = [
  "provider.businesses.view",
  "provider.businesses.manage",
  "provider.licenses.manage",
  "provider.plans.manage",
  "provider.devices.manage",
  "provider.monitoring.view",
  "provider.staff.manage",
  "provider.versions.manage",
  "provider.support.manage",
  "provider.audit.view",
  "provider.settings.manage",
  "provider.builder.manage",
] as const;
export type ProviderPermission = (typeof PROVIDER_PERMISSIONS)[number];

export type SystemRole = "owner" | "branch_manager" | "cashier";

const ALL = [...PERMISSIONS];

export const SYSTEM_ROLE_PERMISSIONS: Record<SystemRole, readonly Permission[]> = {
  owner: ALL,
  branch_manager: [
    "products.view",
    "inventory.view",
    "inventory.adjust",
    "inventory.transfer",
    "employees.manage",
    "people.manage",
    "pos.sell",
    "pos.discount.apply",
    "pos.discount.override",
    "pos.hold",
    "sales.view.own",
    "sales.view.branch",
    "refunds.request",
    "refunds.approve",
    "voids.approve",
    "shifts.operate",
    "shifts.approve",
    "expenses.manage",
    "customers.manage",
    "reports.branch",
    "readings.x",
    "readings.z",
    "receipts.reprint",
    "integrations.orders",
    "tables.serve",
    "kitchen.view",
    "appointments.manage",
    "stays.manage",
  ],
  cashier: [
    "products.view",
    "pos.sell",
    "pos.discount.apply",
    "pos.hold",
    "sales.view.own",
    "refunds.request",
    "shifts.operate",
    "customers.manage",
    "readings.x",
    "tables.serve",
    "kitchen.view",
    "appointments.manage",
    "stays.manage",
  ],
};

/** Permissions that only an owner can grant, even to a custom role. */
export const OWNER_ONLY: ReadonlySet<Permission> = new Set([
  "business.manage",
  "roles.manage",
  "subscriptions.manage",
  "integrations.manage",
  "backups.manage",
]);

export function isPermission(p: string): p is Permission {
  return (PERMISSIONS as readonly string[]).includes(p);
}

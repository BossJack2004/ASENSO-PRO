/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

/**
 * Digital menu and QR ordering.
 *
 * Customers open the menu from a QR at the counter or on a table, pick items
 * and get an order code (QR, barcode and a short number). Nothing is made
 * until the cashier scans the code and the customer pays. That is what stops
 * fake orders from a photographed QR: an unpaid order never reaches the
 * kitchen, and it expires on its own.
 */

/** Minutes an unpaid menu order stays open before it expires. */
export const MENU_ORDER_TTL_MIN = 60;
/** Unpaid orders one phone (network address) may have open at once. */
export const MENU_ORDER_LIMIT_PER_CLIENT = 3;
/** Unpaid orders a branch may have open at once, so a flood cannot bury the cashier. */
export const MENU_ORDER_LIMIT_PER_BRANCH = 60;

export interface MenuPickLine {
  productId: string;
  variantId?: string;
  modifierIds?: string[];
  quantity: number;
  note?: string;
}

export function menuOrderExpired(createdAt: string, now: Date = new Date()): boolean {
  return now.getTime() - Date.parse(createdAt) > MENU_ORDER_TTL_MIN * 60_000;
}

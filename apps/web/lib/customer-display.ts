/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

/**
 * The web POS tells a second window (a monitor or screen facing the customer)
 * what is in the order. Same browser only: nothing leaves the computer.
 */
export const DISPLAY_CHANNEL = "asensopro-customer-display";

export interface DisplayState {
  business: string;
  lines: { name: string; qty: number; amount: number }[];
  total: number;
  /** Set right after a sale is saved, for the thank-you screen. */
  paid?: { total: number; change: number } | null;
}

export function openCustomerDisplay() {
  window.open("/display", "asensopro-display", "popup,width=1024,height=700");
}

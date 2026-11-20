/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

-- A self-order kiosk: the business's own touch screen or tablet runs the menu
-- full screen. Many customers order from the same screen, so the per-phone
-- limit on unpaid orders does not apply to it.
ALTER TABLE menu_qr_codes ADD COLUMN kiosk INTEGER NOT NULL DEFAULT 0;

-- Dine-in or takeout, chosen by the customer on the kiosk or their phone.
ALTER TABLE menu_orders ADD COLUMN order_type TEXT CHECK (order_type IN ('dine_in', 'takeout'));

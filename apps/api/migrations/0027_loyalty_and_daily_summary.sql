/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

-- Suki points: 1 point for every N pesos a named customer pays. 0 = off.
ALTER TABLE businesses ADD COLUMN loyalty_pesos_per_point INTEGER NOT NULL DEFAULT 0 CHECK (loyalty_pesos_per_point >= 0);
-- Why points moved (sale, void, reward, correction).
ALTER TABLE customer_transactions ADD COLUMN note TEXT;
CREATE INDEX IF NOT EXISTS idx_customer_tx_sale ON customer_transactions(sale_id);

-- Morning email with yesterday's sales. Off until the owner turns it on.
ALTER TABLE businesses ADD COLUMN daily_summary_email INTEGER NOT NULL DEFAULT 0 CHECK (daily_summary_email IN (0, 1));

/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

-- Wholesale prices per product: JSON [{"min": 25, "price": 5000}], centavos per unit
-- from that quantity up. NULL means the regular price only.
ALTER TABLE products ADD COLUMN price_tiers TEXT;

-- AsensoPro — Point of Sale & Business Management Platform
-- Built and owned by Precodes IT Solutions | Jack Daniel Pineda (09150652600)
-- Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved. Proprietary — see LICENSE.

-- Palista (customer credit), price history for today's prices, and the export log.
ALTER TABLE customers ADD COLUMN credit_balance INTEGER NOT NULL DEFAULT 0;
-- NULL means no limit.
ALTER TABLE customers ADD COLUMN credit_limit INTEGER;
ALTER TABLE customers ADD COLUMN credit_due_days INTEGER;

CREATE TABLE IF NOT EXISTS customer_ledger (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  customer_id TEXT NOT NULL REFERENCES customers(id),
  branch_id TEXT,
  -- charge adds to what the customer owes; payment and adjust (negative) lower it.
  kind TEXT NOT NULL CHECK (kind IN ('charge','payment','adjust')),
  amount INTEGER NOT NULL,
  sale_id TEXT,
  method TEXT,
  note TEXT,
  recorded_by TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_customer_ledger ON customer_ledger(tenant_id, customer_id, created_at);

CREATE TABLE IF NOT EXISTS price_history (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  product_id TEXT NOT NULL REFERENCES products(id),
  old_price INTEGER NOT NULL,
  new_price INTEGER NOT NULL,
  changed_by TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_price_history ON price_history(tenant_id, product_id, created_at);

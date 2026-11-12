-- AsensoPro — Point of Sale & Business Management Platform
-- Built and owned by Precodes IT Solutions | Jack Daniel Pineda (09150652600)
-- Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved. Proprietary — see LICENSE.

-- Job orders with claim stubs (laundry, repair, printing, tailoring).
-- `code` is the Asenso Code printed as a QR on the stub (AP-JO-000123-XXXXXXXX).
CREATE TABLE job_orders (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  branch_id TEXT NOT NULL REFERENCES branches(id),
  seq INTEGER NOT NULL,
  number TEXT NOT NULL,
  code TEXT NOT NULL UNIQUE,
  customer_id TEXT REFERENCES customers(id),
  customer_name TEXT NOT NULL,
  contact_number TEXT,
  description TEXT,
  items TEXT NOT NULL DEFAULT '[]',
  total INTEGER NOT NULL DEFAULT 0,
  deposit_paid INTEGER NOT NULL DEFAULT 0,
  deposit_method TEXT,
  deposit_reference TEXT,
  deposit_applied INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'received' CHECK (status IN ('received','in_progress','ready','claimed','cancelled')),
  promised_at TEXT,
  ready_at TEXT,
  claimed_at TEXT,
  sale_id TEXT,
  notes TEXT,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (tenant_id, seq)
);
CREATE INDEX idx_job_orders_status ON job_orders(tenant_id, branch_id, status);

CREATE TABLE job_order_events (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  job_order_id TEXT NOT NULL REFERENCES job_orders(id),
  status TEXT NOT NULL,
  note TEXT,
  user_id TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_job_events ON job_order_events(job_order_id);

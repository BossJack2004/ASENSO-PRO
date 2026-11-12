-- AsensoPro — Point of Sale & Business Management Platform
-- Built and owned by Precodes IT Solutions | Jack Daniel Pineda (09150652600)
-- Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved. Proprietary — see LICENSE.

-- Digital menu: QR codes at the counter or on tables, and orders customers
-- place from them. An order is only a request until it is paid at the POS.

CREATE TABLE menu_qr_codes (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  branch_id TEXT NOT NULL REFERENCES branches(id),
  table_id TEXT REFERENCES tables(id),
  label TEXT NOT NULL,
  token TEXT NOT NULL UNIQUE,
  ordering INTEGER NOT NULL DEFAULT 1,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_menu_qr_branch ON menu_qr_codes(tenant_id, branch_id);

CREATE TABLE menu_orders (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  branch_id TEXT NOT NULL REFERENCES branches(id),
  qr_id TEXT NOT NULL REFERENCES menu_qr_codes(id),
  table_id TEXT REFERENCES tables(id),
  table_label TEXT,
  seq INTEGER NOT NULL,
  number TEXT NOT NULL,
  code TEXT NOT NULL UNIQUE,
  items TEXT NOT NULL,
  total INTEGER NOT NULL,
  customer_name TEXT,
  note TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','paid','cancelled')),
  client_hash TEXT,
  sale_id TEXT,
  created_at TEXT NOT NULL,
  paid_at TEXT,
  UNIQUE (tenant_id, seq)
);
CREATE INDEX idx_menu_orders_open ON menu_orders(tenant_id, branch_id, status, created_at);

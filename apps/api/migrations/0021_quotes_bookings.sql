-- AsensoPro — Point of Sale & Business Management Platform
-- Built and owned by Precodes IT Solutions | Jack Daniel Pineda (09150652600)
-- Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved. Proprietary — see LICENSE.

-- Quotations and event bookings, each with an Asenso Code (QT, BK).

CREATE TABLE quotations (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  branch_id TEXT NOT NULL REFERENCES branches(id),
  seq INTEGER NOT NULL,
  number TEXT NOT NULL,
  code TEXT NOT NULL UNIQUE,
  customer_id TEXT REFERENCES customers(id),
  customer_name TEXT NOT NULL,
  contact_number TEXT,
  email TEXT,
  items TEXT NOT NULL DEFAULT '[]',
  subtotal INTEGER NOT NULL DEFAULT 0,
  discount INTEGER NOT NULL DEFAULT 0,
  total INTEGER NOT NULL DEFAULT 0,
  valid_until TEXT,
  notes TEXT,
  terms TEXT,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','sent','accepted','declined','converted','cancelled')),
  accepted_at TEXT,
  accepted_name TEXT,
  converted_type TEXT,
  converted_id TEXT,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (tenant_id, seq)
);
CREATE INDEX idx_quotations_status ON quotations(tenant_id, status);

CREATE TABLE event_bookings (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  branch_id TEXT NOT NULL REFERENCES branches(id),
  seq INTEGER NOT NULL,
  number TEXT NOT NULL,
  code TEXT NOT NULL UNIQUE,
  customer_id TEXT REFERENCES customers(id),
  customer_name TEXT NOT NULL,
  contact_number TEXT,
  title TEXT NOT NULL,
  event_date TEXT NOT NULL,
  event_time TEXT,
  end_date TEXT,
  venue TEXT,
  pax INTEGER,
  items TEXT NOT NULL DEFAULT '[]',
  total INTEGER NOT NULL DEFAULT 0,
  deposit_paid INTEGER NOT NULL DEFAULT 0,
  deposit_method TEXT,
  deposit_applied INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'reserved' CHECK (status IN ('reserved','confirmed','completed','cancelled')),
  quotation_id TEXT REFERENCES quotations(id),
  notes TEXT,
  sale_id TEXT,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (tenant_id, seq)
);
CREATE INDEX idx_event_bookings_date ON event_bookings(tenant_id, event_date);

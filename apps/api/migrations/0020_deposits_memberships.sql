-- AsensoPro — Point of Sale & Business Management Platform
-- Built and owned by Precodes IT Solutions | Jack Daniel Pineda (09150652600)
-- Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved. Proprietary — see LICENSE.

-- Container deposits (water gallons, LPG tanks) and memberships (gym, studio).

CREATE TABLE container_types (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  name TEXT NOT NULL,
  deposit_amount INTEGER NOT NULL CHECK (deposit_amount >= 0),
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

-- One deposit slip: a customer took `quantity` containers and paid the deposit.
CREATE TABLE container_deposits (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  branch_id TEXT NOT NULL REFERENCES branches(id),
  seq INTEGER NOT NULL,
  number TEXT NOT NULL,
  code TEXT NOT NULL UNIQUE,
  type_id TEXT NOT NULL REFERENCES container_types(id),
  customer_id TEXT REFERENCES customers(id),
  customer_name TEXT NOT NULL,
  contact_number TEXT,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  returned INTEGER NOT NULL DEFAULT 0,
  per_container INTEGER NOT NULL,
  paid INTEGER NOT NULL,
  method TEXT NOT NULL,
  refunded INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'out' CHECK (status IN ('out','returned')),
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (tenant_id, seq)
);
CREATE INDEX idx_container_deposits ON container_deposits(tenant_id, status);

CREATE TABLE container_returns (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  deposit_id TEXT NOT NULL REFERENCES container_deposits(id),
  quantity INTEGER NOT NULL,
  refund INTEGER NOT NULL,
  deduction INTEGER NOT NULL DEFAULT 0,
  method TEXT NOT NULL,
  note TEXT,
  user_id TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE membership_plans (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  name TEXT NOT NULL,
  days INTEGER NOT NULL CHECK (days > 0),
  visits INTEGER,
  product_id TEXT NOT NULL REFERENCES products(id),
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE TABLE memberships (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  branch_id TEXT NOT NULL REFERENCES branches(id),
  seq INTEGER NOT NULL,
  number TEXT NOT NULL,
  code TEXT NOT NULL UNIQUE,
  plan_id TEXT NOT NULL REFERENCES membership_plans(id),
  customer_id TEXT REFERENCES customers(id),
  member_name TEXT NOT NULL,
  contact_number TEXT,
  status TEXT NOT NULL DEFAULT 'pending_payment' CHECK (status IN ('pending_payment','active','cancelled')),
  starts_on TEXT,
  ends_on TEXT,
  visits_left INTEGER,
  pending_days INTEGER,
  last_sale_id TEXT,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (tenant_id, seq)
);
CREATE INDEX idx_memberships_end ON memberships(tenant_id, ends_on);

CREATE TABLE membership_checkins (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  membership_id TEXT NOT NULL REFERENCES memberships(id),
  branch_id TEXT,
  user_id TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_checkins ON membership_checkins(membership_id, created_at);

-- Every period paid, so renewals have a history.
CREATE TABLE membership_periods (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  membership_id TEXT NOT NULL REFERENCES memberships(id),
  sale_id TEXT,
  starts_on TEXT NOT NULL,
  ends_on TEXT NOT NULL,
  created_at TEXT NOT NULL
);

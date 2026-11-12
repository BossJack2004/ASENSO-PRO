-- AsensoPro — Point of Sale & Business Management Platform
-- Built and owned by Precodes IT Solutions | Jack Daniel Pineda (09150652600)
-- Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved. Proprietary — see LICENSE.

-- Industry modules (PRD section 15): restaurant and fast food, salon and spa,
-- pharmacy, hotel.

-- Restaurant / fast food -----------------------------------------------------
ALTER TABLE tables ADD COLUMN sort_order INTEGER NOT NULL DEFAULT 0;
ALTER TABLE tables ADD COLUMN archived_at TEXT;
ALTER TABLE held_orders ADD COLUMN table_id TEXT REFERENCES tables(id);
ALTER TABLE held_orders ADD COLUMN guests INTEGER;
CREATE INDEX idx_held_table ON held_orders(tenant_id, table_id, status);

ALTER TABLE kitchen_tickets ADD COLUMN table_label TEXT;
ALTER TABLE kitchen_tickets ADD COLUMN label TEXT;
ALTER TABLE kitchen_tickets ADD COLUMN channel TEXT;
ALTER TABLE kitchen_tickets ADD COLUMN business_date TEXT;
CREATE INDEX idx_kitchen_active ON kitchen_tickets(tenant_id, branch_id, status, created_at);

-- Pickup / ticket numbers restart at 1 every Manila business day per branch.
CREATE TABLE daily_counters (
  tenant_id TEXT NOT NULL,
  branch_id TEXT NOT NULL,
  business_date TEXT NOT NULL,
  kind TEXT NOT NULL,
  last_value INTEGER NOT NULL,
  PRIMARY KEY (tenant_id, branch_id, business_date, kind)
);

-- Salon / spa / barbershop ---------------------------------------------------
ALTER TABLE products ADD COLUMN is_service INTEGER NOT NULL DEFAULT 0;
ALTER TABLE products ADD COLUMN duration_min INTEGER;
ALTER TABLE products ADD COLUMN commission_bps INTEGER NOT NULL DEFAULT 0;
-- Who performed the service on this line (for commissions).
ALTER TABLE sale_items ADD COLUMN staff_id TEXT REFERENCES users(id);

CREATE TABLE appointments (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  branch_id TEXT NOT NULL REFERENCES branches(id),
  service_id TEXT NOT NULL REFERENCES products(id),
  staff_id TEXT REFERENCES users(id),
  customer_id TEXT REFERENCES customers(id),
  customer_name TEXT NOT NULL,
  customer_phone TEXT,
  start_at TEXT NOT NULL,
  end_at TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('booked','confirmed','arrived','in_service','done','cancelled','no_show')),
  notes TEXT,
  sale_id TEXT REFERENCES sales(id),
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_appt_day ON appointments(tenant_id, branch_id, start_at);
CREATE INDEX idx_appt_staff ON appointments(tenant_id, staff_id, start_at);

-- Pharmacy -------------------------------------------------------------------
ALTER TABLE products ADD COLUMN track_batches INTEGER NOT NULL DEFAULT 0;
ALTER TABLE products ADD COLUMN rx_required INTEGER NOT NULL DEFAULT 0;
-- Free text such as "OTC", "Rx", "Dangerous drug (S2)". Validate against FDA/DOH rules per product.
ALTER TABLE products ADD COLUMN classification TEXT;
ALTER TABLE sales ADD COLUMN rx_reference TEXT;
ALTER TABLE inventory_ledger ADD COLUMN batch_id TEXT;
CREATE INDEX idx_ledger_batch ON inventory_ledger(batch_id);

CREATE TABLE product_batches (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  branch_id TEXT NOT NULL REFERENCES branches(id),
  product_id TEXT NOT NULL REFERENCES products(id),
  batch_no TEXT NOT NULL,
  expiry_date TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (branch_id, product_id, batch_no)
);
CREATE INDEX idx_batches_expiry ON product_batches(tenant_id, branch_id, expiry_date);

-- Hotel ----------------------------------------------------------------------
CREATE TABLE rooms (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  branch_id TEXT NOT NULL REFERENCES branches(id),
  number TEXT NOT NULL,
  room_type TEXT NOT NULL,
  -- The service product sold for each night, so room revenue flows through normal sales, VAT and reports.
  product_id TEXT NOT NULL REFERENCES products(id),
  status TEXT NOT NULL DEFAULT 'available' CHECK (status IN ('available','occupied','cleaning','maintenance')),
  archived_at TEXT,
  created_at TEXT NOT NULL,
  UNIQUE (branch_id, number)
);

CREATE TABLE stays (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  branch_id TEXT NOT NULL REFERENCES branches(id),
  room_id TEXT NOT NULL REFERENCES rooms(id),
  customer_id TEXT REFERENCES customers(id),
  guest_name TEXT NOT NULL,
  guest_phone TEXT,
  guests INTEGER NOT NULL DEFAULT 1,
  nightly_rate INTEGER NOT NULL,
  check_in_at TEXT NOT NULL,
  expected_check_out TEXT NOT NULL,
  checked_out_at TEXT,
  status TEXT NOT NULL CHECK (status IN ('in_house','checked_out','cancelled')),
  sale_id TEXT REFERENCES sales(id),
  notes TEXT,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL
);
-- One guest stay per room at a time.
CREATE UNIQUE INDEX idx_one_stay_per_room ON stays(room_id) WHERE status = 'in_house';

CREATE TABLE stay_charges (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  stay_id TEXT NOT NULL REFERENCES stays(id),
  product_id TEXT NOT NULL REFERENCES products(id),
  description TEXT NOT NULL,
  quantity REAL NOT NULL CHECK (quantity > 0),
  unit_price INTEGER NOT NULL,
  posted_by TEXT NOT NULL,
  voided_at TEXT,
  voided_by TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_stay_charges ON stay_charges(stay_id);

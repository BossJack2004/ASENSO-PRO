// AsensoPro — Point of Sale & Business Management Platform
// Built and owned by Precodes IT Solutions
// Owner & Author: Jack Daniel Pineda | Contact: 09150652600
// Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
// Proprietary & Confidential — See LICENSE in repository root.

/// Local SQLite schema. Column names match apps/api/migrations/0001_init.sql
/// for every table that syncs, so payloads map one-to-one. The device holds
/// one business, so tenant_id is omitted locally and added by the server.
library;

const schemaVersion = 5;

/// Version 5: wholesale prices per product, as JSON (same column as the server).
const schemaV5 = <String>['ALTER TABLE products ADD COLUMN price_tiers TEXT'];

const _staffTable = '''(
    id TEXT PRIMARY KEY,
    server_id TEXT,
    full_name TEXT NOT NULL,
    pin_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('owner','branch_manager','cashier','custom')),
    permissions TEXT NOT NULL DEFAULT '[]',
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL
  )''';

/// Version 4: staff from the cloud carry the exact access the owner gave them
/// (role 'custom'). The first staff table refused that role, so cashiers and
/// managers made on the website could not be saved on the device.
const schemaV4 = <String>[
  'CREATE TABLE staff_v4 $_staffTable',
  'INSERT INTO staff_v4 (id, server_id, full_name, pin_hash, role, permissions, active, created_at) SELECT id, server_id, full_name, pin_hash, role, permissions, active, created_at FROM staff',
  'DROP TABLE staff',
  'ALTER TABLE staff_v4 RENAME TO staff',
];

const schemaV1 = <String>[
  '''CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)''',
  '''CREATE TABLE staff (
    id TEXT PRIMARY KEY,
    server_id TEXT,
    full_name TEXT NOT NULL,
    pin_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('owner','branch_manager','cashier')),
    permissions TEXT NOT NULL DEFAULT '[]',
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL
  )''',
  '''CREATE TABLE product_categories (
    id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE, sort_order INTEGER NOT NULL DEFAULT 0,
    archived_at TEXT, version INTEGER NOT NULL DEFAULT 1, updated_at TEXT NOT NULL
  )''',
  '''CREATE TABLE products (
    id TEXT PRIMARY KEY,
    category_id TEXT REFERENCES product_categories(id),
    name TEXT NOT NULL,
    sku TEXT, barcode TEXT,
    unit TEXT NOT NULL DEFAULT 'pc',
    cost_price INTEGER NOT NULL DEFAULT 0,
    selling_price INTEGER NOT NULL,
    track_stock INTEGER NOT NULL DEFAULT 1,
    min_stock REAL NOT NULL DEFAULT 0,
    vat_exempt INTEGER NOT NULL DEFAULT 0,
    is_ingredient INTEGER NOT NULL DEFAULT 0,
    archived_at TEXT,
    version INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL
  )''',
  '''CREATE INDEX idx_products_barcode ON products(barcode)''',
  '''CREATE TABLE product_modifiers (
    id TEXT PRIMARY KEY, product_id TEXT NOT NULL REFERENCES products(id),
    group_name TEXT NOT NULL, name TEXT NOT NULL, price_delta INTEGER NOT NULL DEFAULT 0,
    ingredient_id TEXT, ingredient_qty REAL
  )''',
  '''CREATE TABLE product_recipes (
    product_id TEXT NOT NULL, ingredient_id TEXT NOT NULL, quantity REAL NOT NULL,
    PRIMARY KEY (product_id, ingredient_id)
  )''',
  '''CREATE TABLE inventory_ledger (
    id TEXT PRIMARY KEY, product_id TEXT NOT NULL, quantity REAL NOT NULL,
    movement_type TEXT NOT NULL, reason TEXT, reference_type TEXT, reference_id TEXT,
    user_id TEXT, created_at TEXT NOT NULL,
    -- Pending op that carries this movement to the cloud. While that op is
    -- still pending, the movement is added on top of the last cloud figure.
    pending_key TEXT
  )''',
  '''CREATE INDEX idx_ledger_product ON inventory_ledger(product_id)''',
  // Last on-hand figure received from the cloud, with its time. Empty in standalone mode.
  '''CREATE TABLE cloud_stock (product_id TEXT PRIMARY KEY, on_hand REAL NOT NULL, synced_at TEXT NOT NULL)''',
  '''CREATE TABLE customers (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, contact_number TEXT, email TEXT, notes TEXT,
    sc_pwd_type TEXT, sc_pwd_id TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
  )''',
  '''CREATE TABLE cashier_shifts (
    id TEXT PRIMARY KEY, cashier_id TEXT NOT NULL, status TEXT NOT NULL,
    opening_cash INTEGER NOT NULL, expected_cash INTEGER, actual_cash INTEGER, discrepancy INTEGER,
    closing_note TEXT, opened_at TEXT NOT NULL, closed_at TEXT
  )''',
  '''CREATE TABLE cash_movements (
    id TEXT PRIMARY KEY, shift_id TEXT NOT NULL, type TEXT NOT NULL, amount INTEGER NOT NULL CHECK (amount >= 0),
    reason TEXT, reference_id TEXT, user_id TEXT NOT NULL, created_at TEXT NOT NULL
  )''',
  '''CREATE TABLE sales (
    id TEXT PRIMARY KEY, cashier_id TEXT NOT NULL, shift_id TEXT, customer_id TEXT,
    doc_number TEXT NOT NULL UNIQUE, channel TEXT NOT NULL,
    status TEXT NOT NULL,
    gross_sales INTEGER NOT NULL, line_discounts INTEGER NOT NULL, sc_pwd_discount INTEGER NOT NULL,
    sc_pwd_vat_removed INTEGER NOT NULL, order_discount INTEGER NOT NULL, vatable_sales INTEGER NOT NULL,
    vat_amount INTEGER NOT NULL, vat_exempt_sales INTEGER NOT NULL, total INTEGER NOT NULL,
    paid INTEGER NOT NULL, change_due INTEGER NOT NULL, notes TEXT,
    local_created_at TEXT NOT NULL,
    -- Snapshot of the receipt as issued, so reprints match the original exactly.
    receipt TEXT NOT NULL
  )''',
  '''CREATE INDEX idx_sales_date ON sales(local_created_at)''',
  '''CREATE TABLE sale_items (
    id TEXT PRIMARY KEY, sale_id TEXT NOT NULL REFERENCES sales(id), product_id TEXT NOT NULL,
    name TEXT NOT NULL, quantity REAL NOT NULL, unit_price INTEGER NOT NULL, unit_cost INTEGER NOT NULL DEFAULT 0,
    modifiers TEXT NOT NULL DEFAULT '[]', gross INTEGER NOT NULL, discount INTEGER NOT NULL, net INTEGER NOT NULL,
    refunded_qty REAL NOT NULL DEFAULT 0
  )''',
  '''CREATE TABLE sale_payments (
    id TEXT PRIMARY KEY, sale_id TEXT NOT NULL REFERENCES sales(id), method TEXT NOT NULL,
    amount INTEGER NOT NULL, tendered INTEGER NOT NULL, reference TEXT, card_last4 TEXT
  )''',
  '''CREATE TABLE sale_discounts (
    id TEXT PRIMARY KEY, sale_id TEXT NOT NULL REFERENCES sales(id), kind TEXT NOT NULL,
    amount INTEGER NOT NULL, reason TEXT, id_number TEXT, holder_name TEXT
  )''',
  '''CREATE TABLE sale_refunds (
    id TEXT PRIMARY KEY, sale_id TEXT NOT NULL REFERENCES sales(id), doc_number TEXT NOT NULL,
    items TEXT NOT NULL, amount INTEGER NOT NULL, method TEXT NOT NULL, reason TEXT NOT NULL,
    approved_by TEXT NOT NULL, created_at TEXT NOT NULL
  )''',
  '''CREATE TABLE sale_voids (
    sale_id TEXT PRIMARY KEY REFERENCES sales(id), reason TEXT NOT NULL, approved_by TEXT NOT NULL, created_at TEXT NOT NULL
  )''',
  '''CREATE TABLE held_orders (
    id TEXT PRIMARY KEY, label TEXT, cart TEXT NOT NULL, cashier_id TEXT NOT NULL,
    status TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
  )''',
  '''CREATE TABLE expenses (
    id TEXT PRIMARY KEY, category TEXT NOT NULL, description TEXT, amount INTEGER NOT NULL CHECK (amount > 0),
    expense_date TEXT NOT NULL, payment_method TEXT NOT NULL, recorded_by TEXT NOT NULL, created_at TEXT NOT NULL
  )''',
  '''CREATE TABLE receipt_sequences (doc_type TEXT PRIMARY KEY, last_value INTEGER NOT NULL)''',
  '''CREATE TABLE electronic_journal_entries (
    id TEXT PRIMARY KEY, doc_type TEXT NOT NULL, doc_number TEXT NOT NULL, content TEXT NOT NULL,
    prev_hash TEXT NOT NULL, hash TEXT NOT NULL, created_at TEXT NOT NULL
  )''',
  '''CREATE TABLE daily_readings (
    id TEXT PRIMARY KEY, kind TEXT NOT NULL, z_counter INTEGER, business_date TEXT NOT NULL,
    totals TEXT NOT NULL, grand_total_before INTEGER NOT NULL, grand_total_after INTEGER NOT NULL,
    generated_by TEXT NOT NULL, created_at TEXT NOT NULL
  )''',
  "CREATE UNIQUE INDEX idx_z_once ON daily_readings(business_date) WHERE kind = 'Z'",
  // Work waiting to reach the cloud. See docs/offline-sync.md.
  '''CREATE TABLE pending_ops (
    idempotency_key TEXT PRIMARY KEY, entity TEXT NOT NULL, entity_id TEXT NOT NULL,
    base_version INTEGER, payload TEXT NOT NULL, created_at TEXT NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'pending',
    last_error TEXT, next_attempt_at TEXT
  )''',
  '''CREATE INDEX idx_pending ON pending_ops(status, created_at)''',
];

/// Version 2: product photos, sizes (variants), option groups with limits.
const schemaV2 = <String>[
  '''CREATE TABLE product_variants (
    id TEXT PRIMARY KEY, product_id TEXT NOT NULL REFERENCES products(id),
    name TEXT NOT NULL, price_delta INTEGER NOT NULL DEFAULT 0, sort_order INTEGER NOT NULL DEFAULT 0
  )''',
  'ALTER TABLE product_modifiers ADD COLUMN min_select INTEGER NOT NULL DEFAULT 0',
  'ALTER TABLE product_modifiers ADD COLUMN max_select INTEGER NOT NULL DEFAULT 1',
  'ALTER TABLE product_modifiers ADD COLUMN sort_order INTEGER NOT NULL DEFAULT 0',
  // Photos live as files in the app folder. uploaded = 0 until the cloud has a copy.
  '''CREATE TABLE product_images (
    id TEXT PRIMARY KEY, product_id TEXT NOT NULL, local_path TEXT NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0, uploaded INTEGER NOT NULL DEFAULT 0,
    -- 1 = removed here, waiting to be removed from the cloud too
    deleted INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL
  )''',
  'CREATE INDEX idx_images_product ON product_images(product_id)',
];

/// Version 3: restaurant tables, kitchen tickets with daily numbers, pharmacy fields.
const schemaV3 = <String>[
  '''CREATE TABLE dining_tables (
    id TEXT PRIMARY KEY, label TEXT NOT NULL, seats INTEGER NOT NULL DEFAULT 4,
    sort_order INTEGER NOT NULL DEFAULT 0, archived_at TEXT
  )''',
  'ALTER TABLE held_orders ADD COLUMN table_id TEXT',
  'ALTER TABLE held_orders ADD COLUMN guests INTEGER',
  '''CREATE TABLE kitchen_tickets (
    id TEXT PRIMARY KEY, ticket_number INTEGER NOT NULL, status TEXT NOT NULL,
    table_label TEXT, label TEXT, channel TEXT, items TEXT NOT NULL,
    business_date TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
  )''',
  'CREATE INDEX idx_kitchen_status ON kitchen_tickets(status, created_at)',
  'CREATE TABLE daily_counters (business_date TEXT NOT NULL, kind TEXT NOT NULL, last_value INTEGER NOT NULL, PRIMARY KEY (business_date, kind))',
  'ALTER TABLE products ADD COLUMN rx_required INTEGER NOT NULL DEFAULT 0',
  'ALTER TABLE products ADD COLUMN is_service INTEGER NOT NULL DEFAULT 0',
  'ALTER TABLE sales ADD COLUMN rx_reference TEXT',
];

-- AsensoPro — Point of Sale & Business Management Platform
-- Built and owned by Precodes IT Solutions | Jack Daniel Pineda (09150652600)
-- Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved. Proprietary — see LICENSE.

-- Announcements to businesses, PTU and tax service tracking, and alert history.
CREATE TABLE IF NOT EXISTS announcements (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  tone TEXT NOT NULL DEFAULT 'info' CHECK (tone IN ('info','warning','new')),
  -- NULL audience means every business; otherwise a JSON list of tenant IDs.
  audience TEXT,
  starts_at TEXT NOT NULL,
  ends_at TEXT,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS announcement_dismissals (
  announcement_id TEXT NOT NULL REFERENCES announcements(id),
  user_id TEXT NOT NULL,
  dismissed_at TEXT NOT NULL,
  PRIMARY KEY (announcement_id, user_id)
);

-- Work Precodes does for a business: getting a POS Permit to Use, or a tax filing.
CREATE TABLE IF NOT EXISTS compliance_cases (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  branch_id TEXT REFERENCES branches(id),
  kind TEXT NOT NULL CHECK (kind IN ('ptu','tax_filing','bir_registration','other')),
  title TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'todo' CHECK (status IN ('todo','waiting_documents','submitted','approved','filed','done','cancelled')),
  due_date TEXT,
  reference TEXT,
  assigned_to TEXT,
  note TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_compliance_tenant ON compliance_cases(tenant_id, status);
CREATE INDEX IF NOT EXISTS idx_compliance_due ON compliance_cases(status, due_date);

CREATE TABLE IF NOT EXISTS admin_alerts (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  message TEXT NOT NULL,
  channels TEXT NOT NULL,
  created_at TEXT NOT NULL
);

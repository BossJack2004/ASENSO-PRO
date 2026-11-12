-- AsensoPro — Point of Sale & Business Management Platform
-- Built and owned by Precodes IT Solutions | Jack Daniel Pineda (09150652600)
-- Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved. Proprietary — see LICENSE.

-- Business Builder: tablet tab order and white-label branding per business,
-- and reusable setups ("templates") Precodes can apply in one click.
ALTER TABLE businesses ADD COLUMN tablet_layout TEXT;
ALTER TABLE businesses ADD COLUMN brand TEXT;

CREATE TABLE pos_templates (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  industry TEXT,
  modules TEXT NOT NULL,
  tablet_layout TEXT,
  created_by TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX idx_pos_templates_name ON pos_templates(name);

INSERT OR IGNORE INTO permissions (code, description) VALUES ('provider.builder.manage', 'provider builder manage');
INSERT OR IGNORE INTO role_permissions (role_id, permission_code)
  SELECT id, 'provider.builder.manage' FROM roles WHERE system_role = 'provider_admin';

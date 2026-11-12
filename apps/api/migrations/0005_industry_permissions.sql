-- AsensoPro — Point of Sale & Business Management Platform
-- Built and owned by Precodes IT Solutions | Jack Daniel Pineda (09150652600)
-- Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved. Proprietary — see LICENSE.

-- Permissions for the industry modules, and grants to built-in roles of
-- businesses that registered before this migration.
INSERT OR IGNORE INTO permissions (code, description) VALUES
  ('tables.manage', 'tables manage'),
  ('tables.serve', 'tables serve'),
  ('kitchen.view', 'kitchen view'),
  ('appointments.manage', 'appointments manage'),
  ('rooms.manage', 'rooms manage'),
  ('stays.manage', 'stays manage');

INSERT OR IGNORE INTO role_permissions (role_id, permission_code)
  SELECT r.id, p.code FROM roles r
  JOIN permissions p ON p.code IN ('tables.manage','tables.serve','kitchen.view','appointments.manage','rooms.manage','stays.manage')
  WHERE r.system_role = 'owner';

INSERT OR IGNORE INTO role_permissions (role_id, permission_code)
  SELECT r.id, p.code FROM roles r
  JOIN permissions p ON p.code IN ('tables.serve','kitchen.view','appointments.manage','stays.manage')
  WHERE r.system_role IN ('branch_manager','cashier');

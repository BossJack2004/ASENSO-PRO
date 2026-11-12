-- AsensoPro — Point of Sale & Business Management Platform
-- Built and owned by Precodes IT Solutions | Jack Daniel Pineda (09150652600)
-- Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved. Proprietary — see LICENSE.

-- People and payroll: staff profiles, shift schedules, attendance (DTR),
-- leave, holidays, cash advances, payroll runs and payslips.
-- Money is integer centavos. Dates are Manila business dates (YYYY-MM-DD).

INSERT OR IGNORE INTO permissions (code, description) VALUES
  ('people.manage', 'schedules, attendance and leave approvals'),
  ('payroll.manage', 'salary rates, payroll runs and payslips');

INSERT OR IGNORE INTO role_permissions (role_id, permission_code)
  SELECT r.id, p.code FROM roles r JOIN permissions p ON p.code IN ('people.manage','payroll.manage') WHERE r.system_role = 'owner';
INSERT OR IGNORE INTO role_permissions (role_id, permission_code)
  SELECT r.id, 'people.manage' FROM roles r WHERE r.system_role = 'branch_manager';

CREATE TABLE employee_profiles (
  user_id TEXT PRIMARY KEY REFERENCES users(id),
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  branch_id TEXT REFERENCES branches(id),
  employee_no TEXT,
  position TEXT,
  employment_type TEXT NOT NULL DEFAULT 'regular' CHECK (employment_type IN ('regular','probationary','contractual','part_time','project')),
  rate_type TEXT NOT NULL DEFAULT 'daily' CHECK (rate_type IN ('daily','monthly')),
  rate INTEGER NOT NULL DEFAULT 0,
  days_per_year INTEGER NOT NULL DEFAULT 261,
  pay_schedule TEXT NOT NULL DEFAULT 'semi_monthly' CHECK (pay_schedule IN ('semi_monthly','monthly','weekly')),
  allowance INTEGER NOT NULL DEFAULT 0,
  grace_minutes INTEGER NOT NULL DEFAULT 5,
  hired_on TEXT,
  birthdate TEXT,
  mobile TEXT,
  address TEXT,
  emergency_contact TEXT,
  sss_no TEXT,
  philhealth_no TEXT,
  pagibig_no TEXT,
  tin TEXT,
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_profiles_tenant ON employee_profiles(tenant_id, branch_id);

CREATE TABLE work_schedules (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  branch_id TEXT NOT NULL REFERENCES branches(id),
  work_date TEXT NOT NULL,
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  break_min INTEGER NOT NULL DEFAULT 60,
  assignment TEXT,
  created_at TEXT NOT NULL,
  UNIQUE (user_id, work_date)
);
CREATE INDEX idx_sched_tenant_date ON work_schedules(tenant_id, work_date);

CREATE TABLE attendance (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  branch_id TEXT REFERENCES branches(id),
  work_date TEXT NOT NULL,
  time_in TEXT NOT NULL,
  time_out TEXT,
  source TEXT NOT NULL DEFAULT 'web' CHECK (source IN ('web','tablet','manual')),
  device_id TEXT,
  ot_approved_min INTEGER NOT NULL DEFAULT 0,
  note TEXT,
  edited_by TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (user_id, work_date)
);
CREATE INDEX idx_att_tenant_date ON attendance(tenant_id, work_date);

CREATE TABLE leave_types (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  paid INTEGER NOT NULL DEFAULT 1,
  days_per_year REAL NOT NULL DEFAULT 0,
  archived_at TEXT,
  UNIQUE (tenant_id, code)
);

CREATE TABLE leave_requests (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  leave_type_id TEXT NOT NULL REFERENCES leave_types(id),
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  days REAL NOT NULL,
  reason TEXT,
  attachment_key TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','cancelled')),
  decided_by TEXT,
  decided_at TEXT,
  decision_note TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_leave_tenant ON leave_requests(tenant_id, status);
CREATE INDEX idx_leave_user ON leave_requests(user_id, start_date);

-- tenant_id NULL rows are national holidays every business sees.
CREATE TABLE holidays (
  id TEXT PRIMARY KEY,
  tenant_id TEXT REFERENCES tenants(id),
  holiday_date TEXT NOT NULL,
  name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('regular','special'))
);
CREATE UNIQUE INDEX idx_holiday ON holidays(COALESCE(tenant_id, ''), holiday_date);

CREATE TABLE cash_advances (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  amount INTEGER NOT NULL,
  per_period INTEGER NOT NULL,
  balance INTEGER NOT NULL,
  reason TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','active','paid','rejected')),
  requested_by TEXT,
  approved_by TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_ca_tenant ON cash_advances(tenant_id, status);

CREATE TABLE payroll_runs (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  period_start TEXT NOT NULL,
  period_end TEXT NOT NULL,
  pay_date TEXT NOT NULL,
  pay_schedule TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','released')),
  totals TEXT NOT NULL DEFAULT '{}',
  created_by TEXT,
  created_at TEXT NOT NULL,
  released_at TEXT
);
CREATE INDEX idx_runs_tenant ON payroll_runs(tenant_id, period_start);

CREATE TABLE payslips (
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES payroll_runs(id),
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  basic_pay INTEGER NOT NULL,
  gross INTEGER NOT NULL,
  deductions INTEGER NOT NULL,
  net INTEGER NOT NULL,
  detail TEXT NOT NULL,
  adjustments TEXT NOT NULL DEFAULT '{}',
  UNIQUE (run_id, user_id)
);
CREATE INDEX idx_payslips_user ON payslips(user_id);

INSERT INTO holidays (id, tenant_id, holiday_date, name, kind) VALUES
  ('ph-2026-01-01', NULL, '2026-01-01', 'New Year''s Day', 'regular'),
  ('ph-2026-04-02', NULL, '2026-04-02', 'Maundy Thursday', 'regular'),
  ('ph-2026-04-03', NULL, '2026-04-03', 'Good Friday', 'regular'),
  ('ph-2026-04-04', NULL, '2026-04-04', 'Black Saturday', 'special'),
  ('ph-2026-04-09', NULL, '2026-04-09', 'Araw ng Kagitingan', 'regular'),
  ('ph-2026-05-01', NULL, '2026-05-01', 'Labor Day', 'regular'),
  ('ph-2026-06-12', NULL, '2026-06-12', 'Independence Day', 'regular'),
  ('ph-2026-08-21', NULL, '2026-08-21', 'Ninoy Aquino Day', 'special'),
  ('ph-2026-08-31', NULL, '2026-08-31', 'National Heroes Day', 'regular'),
  ('ph-2026-11-01', NULL, '2026-11-01', 'All Saints'' Day', 'special'),
  ('ph-2026-11-30', NULL, '2026-11-30', 'Bonifacio Day', 'regular'),
  ('ph-2026-12-08', NULL, '2026-12-08', 'Feast of the Immaculate Conception', 'special'),
  ('ph-2026-12-24', NULL, '2026-12-24', 'Christmas Eve', 'special'),
  ('ph-2026-12-25', NULL, '2026-12-25', 'Christmas Day', 'regular'),
  ('ph-2026-12-30', NULL, '2026-12-30', 'Rizal Day', 'regular'),
  ('ph-2026-12-31', NULL, '2026-12-31', 'Last day of the year', 'special'),
  ('ph-2027-01-01', NULL, '2027-01-01', 'New Year''s Day', 'regular'),
  ('ph-2027-03-25', NULL, '2027-03-25', 'Maundy Thursday', 'regular'),
  ('ph-2027-03-26', NULL, '2027-03-26', 'Good Friday', 'regular'),
  ('ph-2027-03-27', NULL, '2027-03-27', 'Black Saturday', 'special'),
  ('ph-2027-04-09', NULL, '2027-04-09', 'Araw ng Kagitingan', 'regular'),
  ('ph-2027-05-01', NULL, '2027-05-01', 'Labor Day', 'regular'),
  ('ph-2027-06-12', NULL, '2027-06-12', 'Independence Day', 'regular'),
  ('ph-2027-08-30', NULL, '2027-08-30', 'National Heroes Day', 'regular'),
  ('ph-2027-11-30', NULL, '2027-11-30', 'Bonifacio Day', 'regular'),
  ('ph-2027-12-25', NULL, '2027-12-25', 'Christmas Day', 'regular'),
  ('ph-2027-12-30', NULL, '2027-12-30', 'Rizal Day', 'regular');

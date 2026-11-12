-- AsensoPro — Point of Sale & Business Management Platform
-- Built and owned by Precodes IT Solutions | Jack Daniel Pineda (09150652600)
-- Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved. Proprietary — see LICENSE.

-- Hourly pay, paid hours per day, and staff accounts made by the owner.
--
-- employee_profiles is rebuilt because SQLite cannot change a CHECK
-- constraint in place. Every column and row is kept.
PRAGMA defer_foreign_keys = true;

CREATE TABLE employee_profiles_new (
  user_id TEXT PRIMARY KEY REFERENCES users(id),
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  branch_id TEXT REFERENCES branches(id),
  employee_no TEXT,
  position TEXT,
  employment_type TEXT NOT NULL DEFAULT 'regular' CHECK (employment_type IN ('regular','probationary','contractual','part_time','project')),
  rate_type TEXT NOT NULL DEFAULT 'daily' CHECK (rate_type IN ('hourly','daily','monthly')),
  rate INTEGER NOT NULL DEFAULT 0,
  -- Paid hours in one working day. Turns an hourly rate into a daily rate.
  hours_per_day REAL NOT NULL DEFAULT 8 CHECK (hours_per_day > 0 AND hours_per_day <= 16),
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
INSERT INTO employee_profiles_new (user_id, tenant_id, branch_id, employee_no, position, employment_type, rate_type, rate, days_per_year, pay_schedule, allowance, grace_minutes, hired_on, birthdate, mobile, address, emergency_contact, sss_no, philhealth_no, pagibig_no, tin, updated_at)
  SELECT user_id, tenant_id, branch_id, employee_no, position, employment_type, rate_type, rate, days_per_year, pay_schedule, allowance, grace_minutes, hired_on, birthdate, mobile, address, emergency_contact, sss_no, philhealth_no, pagibig_no, tin, updated_at FROM employee_profiles;
DROP TABLE employee_profiles;
ALTER TABLE employee_profiles_new RENAME TO employee_profiles;
CREATE INDEX idx_profiles_tenant ON employee_profiles(tenant_id, branch_id);

-- Set when the owner makes the account or resets the password. The person
-- is asked to choose their own password at the next sign-in.
ALTER TABLE users ADD COLUMN must_change_password INTEGER NOT NULL DEFAULT 0;

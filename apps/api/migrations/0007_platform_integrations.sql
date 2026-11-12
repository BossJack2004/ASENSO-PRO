-- AsensoPro — Point of Sale & Business Management Platform
-- Built and owned by Precodes IT Solutions | Jack Daniel Pineda (09150652600)
-- Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved. Proprietary — see LICENSE.

-- Platform-wide settings entered by Precodes in the provider console:
-- Google sign-in, Brevo email and HitPay payments. Secrets are AES-GCM
-- encrypted with CREDENTIALS_KEY; value holds plain settings.
CREATE TABLE platform_settings (
  key TEXT PRIMARY KEY,
  value TEXT,
  value_enc TEXT,
  iv TEXT,
  updated_by TEXT,
  updated_at TEXT NOT NULL
);

INSERT OR IGNORE INTO permissions (code, description) VALUES ('provider.settings.manage', 'provider settings manage');
INSERT OR IGNORE INTO role_permissions (role_id, permission_code)
  SELECT id, 'provider.settings.manage' FROM roles WHERE system_role = 'provider_admin';

-- Google accounts linked to users.
ALTER TABLE users ADD COLUMN google_sub TEXT;
CREATE UNIQUE INDEX idx_users_google_sub ON users(google_sub) WHERE google_sub IS NOT NULL;

-- One-time password reset links sent by email.
CREATE TABLE password_resets (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  expires_at TEXT NOT NULL,
  used_at TEXT,
  created_at TEXT NOT NULL
);

-- Every email sent through Brevo. dedupe_key stops the daily trial reminder
-- from sending twice to the same business.
CREATE TABLE email_log (
  id TEXT PRIMARY KEY,
  tenant_id TEXT,
  to_email TEXT NOT NULL,
  template TEXT NOT NULL,
  dedupe_key TEXT UNIQUE,
  status TEXT NOT NULL CHECK (status IN ('sent','failed','skipped')),
  provider_message_id TEXT,
  error TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_email_log_created ON email_log(created_at);

-- Online payments through HitPay. A completed payment creates and activates
-- a license key for the tenant.
CREATE TABLE payments (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  plan_id TEXT NOT NULL REFERENCES subscription_plans(id),
  amount INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'PHP',
  provider TEXT NOT NULL DEFAULT 'hitpay',
  provider_request_id TEXT UNIQUE,
  provider_payment_id TEXT,
  checkout_url TEXT,
  status TEXT NOT NULL CHECK (status IN ('pending','completed','failed','expired')),
  license_id TEXT,
  created_by TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_payments_tenant ON payments(tenant_id, created_at);

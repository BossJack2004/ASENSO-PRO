-- AsensoPro — Point of Sale & Business Management Platform
-- Built and owned by Precodes IT Solutions | Jack Daniel Pineda (09150652600)
-- Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved. Proprietary — see LICENSE.

-- BIR Form 2307 Creditable Withholding Tax (CWT) certificates from corporate clients.
CREATE TABLE IF NOT EXISTS tax_withholding_credits (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  client_name TEXT NOT NULL,
  client_tin TEXT,
  certificate_date TEXT NOT NULL,
  year INTEGER NOT NULL,
  quarter INTEGER NOT NULL CHECK (quarter BETWEEN 1 AND 4),
  gross_amount INTEGER NOT NULL DEFAULT 0 CHECK (gross_amount >= 0),
  tax_withheld INTEGER NOT NULL CHECK (tax_withheld > 0),
  atc_code TEXT,
  notes TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_tax_cwt_tenant_year ON tax_withholding_credits (tenant_id, year, quarter);


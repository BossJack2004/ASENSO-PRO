-- AsensoPro — Point of Sale & Business Management Platform
-- Built and owned by Precodes IT Solutions | Jack Daniel Pineda (09150652600)
-- Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved. Proprietary — see LICENSE.

-- Each business gets its own staff login link: app.asensopro.com/<slug>/login.
-- Staff sign in only there; the owner can also use the main login.
ALTER TABLE businesses ADD COLUMN slug TEXT;
-- Businesses made before this get a short placeholder; the owner can pick a nicer one in Settings.
UPDATE businesses SET slug = 'shop-' || lower(substr(replace(tenant_id, '-', ''), 1, 8)) WHERE slug IS NULL;
CREATE UNIQUE INDEX idx_businesses_slug ON businesses(slug);

-- Old link names keep working after a rename and send people to the new one.
CREATE TABLE business_slug_history (
  slug TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  replaced_at TEXT NOT NULL
);

-- Set by Precodes in the Business Builder to stop the owner changing the logo and colors.
ALTER TABLE businesses ADD COLUMN brand_locked INTEGER NOT NULL DEFAULT 0;

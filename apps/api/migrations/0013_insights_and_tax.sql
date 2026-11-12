-- AsensoPro — Point of Sale & Business Management Platform
-- Built and owned by Precodes IT Solutions | Jack Daniel Pineda (09150652600)
-- Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved. Proprietary — see LICENSE.

-- Owner insights and tax page.
-- How the business pays income tax, for the estimates on the tax page.
ALTER TABLE businesses ADD COLUMN tax_regime TEXT NOT NULL DEFAULT 'graduated' CHECK (tax_regime IN ('graduated','eight_percent','corporate'));
-- Input VAT and supplier on expenses, so VAT-registered businesses can see VAT payable.
ALTER TABLE expenses ADD COLUMN input_vat INTEGER NOT NULL DEFAULT 0 CHECK (input_vat >= 0);
ALTER TABLE expenses ADD COLUMN supplier_name TEXT;
ALTER TABLE expenses ADD COLUMN supplier_tin TEXT;
CREATE INDEX IF NOT EXISTS idx_expenses_tenant_date ON expenses(tenant_id, expense_date);

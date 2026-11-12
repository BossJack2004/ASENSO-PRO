-- AsensoPro — Point of Sale & Business Management Platform
-- Built and owned by Precodes IT Solutions | Jack Daniel Pineda (09150652600)
-- Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved. Proprietary — see LICENSE.

-- The kind of business picked at sign-up (see packages/core/src/industries.ts).
-- business_type keeps the nine base types reports group by; industry is the
-- specific choice, and industry_label holds the owner's own words for "custom".
ALTER TABLE businesses ADD COLUMN industry TEXT;
ALTER TABLE businesses ADD COLUMN industry_label TEXT;
UPDATE businesses SET industry = business_type WHERE industry IS NULL AND business_type <> 'other';

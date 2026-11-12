-- AsensoPro — Point of Sale & Business Management Platform
-- Built and owned by Precodes IT Solutions | Jack Daniel Pineda (09150652600)
-- Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved. Proprietary — see LICENSE.

-- Product photos and option editing.
ALTER TABLE product_images ADD COLUMN content_type TEXT NOT NULL DEFAULT 'image/jpeg';
ALTER TABLE product_images ADD COLUMN size_bytes INTEGER NOT NULL DEFAULT 0;
ALTER TABLE product_images ADD COLUMN created_at TEXT NOT NULL DEFAULT '1970-01-01T00:00:00.000Z';
CREATE INDEX idx_product_images_product ON product_images(tenant_id, product_id);

-- Options are archived, not deleted, because delivery-platform mappings and
-- past sale lines refer to them.
ALTER TABLE product_modifiers ADD COLUMN archived_at TEXT;
ALTER TABLE product_modifiers ADD COLUMN sort_order INTEGER NOT NULL DEFAULT 0;
ALTER TABLE product_variants ADD COLUMN sort_order INTEGER NOT NULL DEFAULT 0;
CREATE INDEX idx_variants_product ON product_variants(tenant_id, product_id);
CREATE INDEX idx_modifiers_product ON product_modifiers(tenant_id, product_id);

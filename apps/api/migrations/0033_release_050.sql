/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

-- 0.5.0: pay inside the cart with no pop-ups (one tap on Exact or a bill),
-- change shown in the cart, inline discount, SC/PWD, delivery and held orders,
-- Undo on Clear, full-page cart on phones, optional auto-print, add a scanned
-- barcode on the spot, spreadsheet template, Change prices, Forgot PIN,
-- a short first-use guide, Help, and the business logo on receipts.
INSERT OR IGNORE INTO application_versions (id, platform, version, min_supported, download_url, release_notes, released_at) VALUES
  ('rel_win_050', 'windows', '0.5.0', '0.1.0', '/releases/AsensoPro-Setup-x64-v0.5.0.exe', 'Faster selling: pay right in the cart, no pop-ups. Tap Exact or the bill the customer gave and the change shows at once. Discount, Senior/PWD, delivery and held orders open inside the cart. Undo after Clear. Add a new barcode on the spot, Forgot PIN, Help, and your logo on receipts. Your data stays when you update.', '2026-11-26T06:00:00.000Z'),
  ('rel_and_050', 'android', '0.5.0', '0.1.0', '/releases/AsensoPro-Android-v0.5.0.apk', 'Faster selling: pay right in the cart, no pop-ups. Tap Exact or the bill the customer gave and the change shows at once. The cart opens as its own page. Add a new barcode on the spot, Forgot PIN, Help, and your logo on receipts. Your data stays when you update.', '2026-11-26T06:00:00.000Z');

UPDATE application_versions SET download_url = '/downloads' WHERE id IN ('rel_win_040', 'rel_and_040');

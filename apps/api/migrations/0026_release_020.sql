/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

-- 0.2.0: Windows installer, per-device Android APKs, Bluetooth receipt printers,
-- update notices, starter items. The 0.1.0 files are replaced on the download page.
INSERT OR IGNORE INTO application_versions (id, platform, version, min_supported, download_url, release_notes, released_at) VALUES
  ('rel_win_020', 'windows', '0.2.0', '0.1.0', '/releases/AsensoPro-Setup-x64-v0.2.0.exe', 'Windows installer with Start menu and desktop shortcuts (no administrator password needed). Sales data now lives in your Windows profile so it survives updates; data from 0.1.0 is moved automatically. Update notices, starter items for your kind of business, and a first cashier during setup.', '2026-11-13T08:00:00.000Z'),
  ('rel_and_020', 'android', '0.2.0', '0.1.0', '/releases/AsensoPro-Android-v0.2.0.apk', 'Smaller download for each kind of phone. Direct printing to Bluetooth 58 mm and 80 mm thermal printers with a test page. Update notices, starter items for your kind of business, and a first cashier during setup.', '2026-11-13T08:00:00.000Z');

-- The 0.1.0 files are no longer hosted; point their rows at the download page.
UPDATE application_versions SET download_url = '/downloads' WHERE id IN ('rel_win_010', 'rel_and_010');

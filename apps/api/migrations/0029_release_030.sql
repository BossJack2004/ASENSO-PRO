/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

-- 0.3.0: connect a device by scanning its QR code from the website. Devices
-- already set up keep working and keep their data; nothing changes for them.
INSERT OR IGNORE INTO application_versions (id, platform, version, min_supported, download_url, release_notes, released_at) VALUES
  ('rel_win_030', 'windows', '0.3.0', '0.1.0', '/releases/AsensoPro-Setup-x64-v0.3.0.exe', 'Connect a computer by QR code: open the app, then on the website tap Connect a device and scan. Nothing to type on the device. Staff made on the website now sign in here with their PIN and see what their role allows. Business and receipt details follow the website.', '2026-11-13T12:00:00.000Z'),
  ('rel_and_030', 'android', '0.3.0', '0.1.0', '/releases/AsensoPro-Android-v0.3.0.apk', 'Connect a tablet or phone by QR code: open the app, then on the website tap Connect a device and scan. Nothing to type on the device. Staff made on the website now sign in here with their PIN and see what their role allows. Business and receipt details follow the website.', '2026-11-13T12:00:00.000Z');

-- The 0.2.0 files are replaced on the download page.
UPDATE application_versions SET download_url = '/downloads' WHERE id IN ('rel_win_020', 'rel_and_020');

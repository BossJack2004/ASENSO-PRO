/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

-- 0.4.0: sign in once or scan a QR to connect, 6-digit PINs, a new PIN screen,
-- menus that fit any screen, wholesale prices, combos, today's prices,
-- delivery details, order numbers, and the self-order kiosk.
INSERT OR IGNORE INTO application_versions (id, platform, version, min_supported, download_url, release_notes, released_at) VALUES
  ('rel_win_040', 'windows', '0.4.0', '0.1.0', '/releases/AsensoPro-Setup-x64-v0.4.0.exe', 'Connect by signing in once or scanning a QR. New PIN screen with your business name and team. Menus fit any window. Wholesale prices, combo meals, today''s prices, delivery details and order numbers on receipts. Your data stays when you update.', '2026-11-20T06:00:00.000Z'),
  ('rel_and_040', 'android', '0.4.0', '0.1.0', '/releases/AsensoPro-Android-v0.4.0.apk', 'Connect by scanning a QR or signing in once. New PIN screen with your business name and team. Wholesale prices, combo meals, today''s prices, delivery details and order numbers on receipts. Your data stays when you update.', '2026-11-20T06:00:00.000Z');

UPDATE application_versions SET download_url = '/downloads' WHERE id IN ('rel_win_030', 'rel_and_030');

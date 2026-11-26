/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

-- 0.5.1: the peso sign prints on receipts, a cleaner receipt screen on phones,
-- a pickup screen with a Back button, and plain words in Settings.
INSERT OR IGNORE INTO application_versions (id, platform, version, min_supported, download_url, release_notes, released_at) VALUES
  ('rel_win_051', 'windows', '0.5.1', '0.1.0', '/releases/AsensoPro-Setup-x64-v0.5.1.exe', 'The peso sign (₱) now prints on receipts, quotes and slips. Cleaner receipt screen. Settings in plain words. Your data stays when you update.', '2026-11-26T15:30:00.000Z'),
  ('rel_and_051', 'android', '0.5.1', '0.1.0', '/releases/AsensoPro-Android-v0.5.1.apk', 'The peso sign (₱) now prints on receipts. Receipt buttons no longer hide behind the phone''s buttons. The kitchen pickup screen has a Back button and fits phones. Settings in plain words. Your data stays when you update.', '2026-11-26T15:30:00.000Z');

UPDATE application_versions SET download_url = '/downloads' WHERE id IN ('rel_win_050', 'rel_and_050');

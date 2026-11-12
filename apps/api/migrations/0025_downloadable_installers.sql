/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

UPDATE application_versions
   SET download_url = '/releases/AsensoPro-Windows-x64-v0.1.0.zip',
       release_notes = 'AsensoPro Windows 10/11 (64-bit) Desktop POS v0.1.0 (15.7 MB ZIP, SHA-256: 23338759659ea2b5dde3fdbb6d7b234ec0b3b35d8fd4c1a36e2445869304b418). Includes offline SQLite ledger, USB/Bluetooth printer & scale support, BIR invoice layout, Senior/PWD discounts, freelancer invoicing, and cloud sync.',
       released_at = '2026-11-12T08:00:00.000Z'
 WHERE id = 'rel_win_010';

UPDATE application_versions
   SET download_url = '/releases/AsensoPro-Android-v0.1.0.apk',
       release_notes = 'AsensoPro Android 8+ Tablet & Phone POS v0.1.0 (78.2 MB APK, SHA-256: ab2520f1648f1f5f95f11e3f95be5af37542de115cf55225861d2c1dd44c10f2). Signed universal release APK (arm64-v8a, armeabi-v7a, x86_64) with camera barcode scanning, offline sales through brownouts, PDF/Bluetooth receipts, and cloud sync.',
       released_at = '2026-11-12T08:00:00.000Z'
 WHERE id = 'rel_and_010';

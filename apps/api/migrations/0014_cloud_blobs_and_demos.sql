-- AsensoPro — Point of Sale & Business Management Platform
-- Built and owned by Precodes IT Solutions | Jack Daniel Pineda (09150652600)
-- Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved. Proprietary — see LICENSE.

-- D1 fallback blob storage when R2 buckets are not bound, demo leads from the public website, and initial app release rows.

CREATE TABLE IF NOT EXISTS stored_blobs (
  key TEXT PRIMARY KEY,
  content_type TEXT,
  data BLOB NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS demo_requests (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  business_name TEXT NOT NULL,
  business_type TEXT NOT NULL,
  contact TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'new',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_demo_requests_created ON demo_requests (created_at DESC);

INSERT OR IGNORE INTO application_versions (id, platform, version, min_supported, download_url, release_notes, released_at) VALUES
  ('rel_win_010', 'windows', '0.1.0', '0.1.0', '/pos', 'Initial AsensoPro Windows desktop POS and browser Web POS release with offline SQLite ledger, BIR invoice layout, Senior/PWD discounts, and cloud sync.', '2026-11-11T00:00:00.000Z'),
  ('rel_mac_010', 'macos', '0.1.0', '0.1.0', '/pos', 'Initial AsensoPro macOS POS and browser Web POS release with offline sync, staff schedules, and owner reports.', '2026-11-11T00:00:00.000Z'),
  ('rel_and_010', 'android', '0.1.0', '0.1.0', '/pos', 'Initial AsensoPro Android tablet & phone POS release with offline sales, receipt PDF sharing/printing, and barcode support.', '2026-11-11T00:00:00.000Z'),
  ('rel_ios_010', 'ios', '0.1.0', '0.1.0', '/pos', 'Initial AsensoPro iPhone & iPad POS release with table ordering, bookings, and owner dashboard.', '2026-11-11T00:00:00.000Z');

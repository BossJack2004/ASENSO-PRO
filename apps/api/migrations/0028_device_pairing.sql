/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

-- Connect a tablet or computer by QR code. The app asks for a short code and
-- shows it as a QR; someone signed in on the website scans it and approves;
-- the app then collects its device registration and session.
CREATE TABLE device_pairings (
  id TEXT PRIMARY KEY,
  -- Eight characters shown on the device and inside the QR.
  code TEXT NOT NULL UNIQUE,
  -- SHA-256 of a secret only the device holds, so only it can collect the result.
  secret_hash TEXT NOT NULL,
  platform TEXT NOT NULL CHECK (platform IN ('android','ios','windows','macos','linux','web')),
  device_name TEXT,
  hardware_fingerprint TEXT NOT NULL,
  app_version TEXT,
  -- A device that already issued receipts offline keeps its receipt prefix.
  terminal_code TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','claimed')),
  tenant_id TEXT REFERENCES tenants(id),
  branch_id TEXT REFERENCES branches(id),
  device_id TEXT REFERENCES registered_devices(id),
  approved_by TEXT REFERENCES users(id),
  approved_at TEXT,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_device_pairings_expires ON device_pairings(expires_at);

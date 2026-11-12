-- AsensoPro — Point of Sale & Business Management Platform
-- Built and owned by Precodes IT Solutions | Jack Daniel Pineda (09150652600)
-- Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved. Proprietary — see LICENSE.

-- Security Center: aggregated attack/threat telemetry and active IP blocklist.
CREATE TABLE IF NOT EXISTS security_events (
  id TEXT PRIMARY KEY,
  dedupe_key TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL,
  severity TEXT NOT NULL CHECK (severity IN ('critical', 'high', 'medium', 'low')),
  ip TEXT NOT NULL,
  method TEXT,
  path TEXT,
  target_email TEXT,
  user_id TEXT,
  tenant_id TEXT,
  summary TEXT NOT NULL,
  detail TEXT,
  hit_count INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'blocked', 'resolved')),
  resolved_at TEXT,
  resolved_by TEXT,
  first_seen_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_security_events_status_time
  ON security_events (status, last_seen_at DESC);

CREATE INDEX IF NOT EXISTS idx_security_events_ip
  ON security_events (ip);

CREATE TABLE IF NOT EXISTS blocked_ips (
  ip TEXT PRIMARY KEY,
  reason TEXT NOT NULL,
  expires_at TEXT,
  blocked_by TEXT,
  hit_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_blocked_ips_expires
  ON blocked_ips (expires_at);


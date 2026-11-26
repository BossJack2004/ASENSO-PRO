/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

-- CPAlly (accounting and BIR books): each business pastes its own CPAlly API
-- key. Sales, voids and refunds are sent from the server (CPAlly refuses calls
-- from browsers and apps). The key is AES-GCM encrypted like other credentials.
CREATE TABLE accounting_links (
  tenant_id TEXT PRIMARY KEY REFERENCES tenants(id),
  provider TEXT NOT NULL DEFAULT 'cpally' CHECK (provider IN ('cpally')),
  key_ciphertext TEXT NOT NULL,
  key_iv TEXT NOT NULL,
  key_hint TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('connected','error','paused')),
  -- 1: sales are saved Verified in CPAlly and count for BIR at once.
  mark_verified INTEGER NOT NULL DEFAULT 0,
  -- Sales made from this moment on are sent (ISO time).
  send_from TEXT NOT NULL,
  last_run_at TEXT,
  last_success_at TEXT,
  last_error TEXT,
  connected_by TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- One row per thing sent: a sale, its void, or a refund (credit memo).
CREATE TABLE accounting_exports (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  kind TEXT NOT NULL CHECK (kind IN ('sale','void','refund')),
  ref_id TEXT NOT NULL,
  sale_id TEXT NOT NULL,
  doc_number TEXT NOT NULL,
  -- sent, skipped (nothing to send), retry (will try again), attention (a person must look)
  status TEXT NOT NULL CHECK (status IN ('sent','skipped','retry','attention')),
  attempts INTEGER NOT NULL DEFAULT 0,
  next_attempt_at TEXT,
  amount INTEGER NOT NULL DEFAULT 0,
  external_id TEXT,
  external_number TEXT,
  external_total INTEGER,
  review_status TEXT,
  error_code TEXT,
  last_error TEXT,
  request_id TEXT,
  -- For sales: which CPAlly line numbers each sale item went to, for credit memos.
  meta TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (tenant_id, kind, ref_id)
);
CREATE INDEX idx_accounting_exports_status ON accounting_exports (tenant_id, status, next_attempt_at);
CREATE INDEX idx_accounting_exports_sale ON accounting_exports (tenant_id, sale_id);

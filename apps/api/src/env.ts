/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

import type { D1Database } from "./db.js";

export interface R2BucketLike {
  put(key: string, value: ArrayBuffer | string, opts?: unknown): Promise<unknown>;
  get(key: string): Promise<{ arrayBuffer(): Promise<ArrayBuffer> } | null>;
}

export interface QueueLike {
  send(message: unknown): Promise<void>;
}

export interface Env {
  DB: D1Database;
  BACKUPS?: R2BucketLike;
  /** Product photos. Falls back to BACKUPS when not bound. */
  MEDIA?: R2BucketLike;
  JOBS?: QueueLike;
  /** HMAC key for access tokens. 32+ random bytes, base64. */
  JWT_SECRET: string;
  /** Ed25519 private/public JWK (JSON strings) for offline license tokens. */
  LICENSE_PRIVATE_JWK: string;
  LICENSE_PUBLIC_JWK: string;
  /** AES-256-GCM key for integration credentials, base64 of 32 bytes. */
  CREDENTIALS_KEY: string;
  /** Shared secret for mock-mode webhooks. Real platforms use their own scheme. */
  MOCK_WEBHOOK_SECRET: string;
  GRABFOOD_WEBHOOK_SECRET?: string;
  FOODPANDA_WEBHOOK_SECRET?: string;
  /** Comma-separated origins allowed to call the API from a browser. */
  ALLOWED_ORIGINS?: string;
  /** Fallbacks when a setting is not saved in the provider console. */
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  BREVO_API_KEY?: string;
  /** Default sender for Brevo emails; the provider console can override both. */
  BREVO_SENDER_EMAIL?: string;
  BREVO_SENDER_NAME?: string;
  HITPAY_API_KEY?: string;
  HITPAY_SALT?: string;
  /** Public URLs used in emails and payment redirects. */
  WEB_URL?: string;
  API_URL?: string;
  /** CPAlly Sales API base; tests point it elsewhere. Default https://api.cpally.ph. */
  CPALLY_API_URL?: string;
  /** Test hook: replaces global fetch for calls to Google, Brevo and HitPay. */
  OUTBOUND_FETCH?: typeof fetch;
  /** Set to "1" only when bootstrapping the first provider admin. */
  ALLOW_PROVIDER_BOOTSTRAP?: string;
}

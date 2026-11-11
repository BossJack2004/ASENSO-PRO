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
  /** Set to "1" only when bootstrapping the first provider admin. */
  ALLOW_PROVIDER_BOOTSTRAP?: string;
}

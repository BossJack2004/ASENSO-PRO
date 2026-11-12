# Security

## Tenant isolation

- The tenant comes from the access token, never from the request. Route code reads `ctx.auth.tenantId`.
- Every query on tenant-owned data includes `tenant_id = ?`. Lookups by ID use `WHERE id = ? AND tenant_id = ?`, so another tenant's ID returns 404, not 403. The API does not confirm that a record exists elsewhere.
- Branch-level access goes through `assertBranch` (branch belongs to tenant, user assigned to it) or `branchFilter` (SQL fragment limiting rows to assigned branches).
- Provider staff have no tenant. `requireTenant` rejects them, so provider tools cannot read sales, customers or stock. Support sees diagnostics for a ticket only while the business owner's time-limited grant is active, and each view is audited.

The test "tenant isolation" tries to read, edit and sync another tenant's sale, product, inventory and device.

## Authentication

| Item | Implementation |
|---|---|
| Passwords | PBKDF2-SHA256, 100,000 iterations (Workers maximum), 16-byte salt |
| Cashier PINs | Same hash. Used for manager approvals and offline sign-in. |
| Access tokens | HS256 JWT, 15 minutes |
| Refresh tokens | Random 32 bytes, stored as SHA-256, single use, 30 days |
| Lockout | 5 wrong passwords → 15 minutes |
| Unknown email | Still runs a hash so response time does not reveal which emails exist |
| 2FA | TOTP (RFC 6238). Required for provider staff. Available to owners. Secret stored AES-GCM encrypted. |
| Revocation | Disabling a user or revoking a device ends its sessions at once. Permissions are read fresh each request. |

## Secrets and credentials

- Worker secrets (`JWT_SECRET`, license keys, `CREDENTIALS_KEY`, webhook secrets) live in Cloudflare secrets, never in the repo. `scripts/gen-keys.ts` creates them.
- Delivery platform credentials are encrypted with AES-256-GCM before storage. They are never returned by any endpoint. Rotation revokes the old row and adds a new one.
- `redact()` replaces fields named like password, secret, token, authorization, api key, credential or pin before anything goes to `audit_logs`, `integration_logs`, `sync_logs`, webhook header storage or support diagnostics.
- Card data: only the last 4 digits are accepted.

## Webhooks

Signature checked before parsing. Invalid signatures are stored as `rejected` and answered 401. Valid events are stored before processing. Each platform's verification scheme goes in its connector; the mock connector uses HMAC-SHA256 over the raw body with a constant-time compare.

## Rate limits and DoS protection

- **Edge L7 shield (`apps/site/_worker.js`):** Bounded in-memory per-IP counters (`8,192` keys max) drop burst floods at the Cloudflare Pages edge before calling the Next.js or API Workers (`8/min` on registration/password/demo forms, `20/min` on auth POSTs, `300/min` across dynamic routes). Requests with URLs over `4,096` chars return `414`; bodies over `32 KB` on auth routes or `6 MB` on general routes return `413` before buffering.
- **API rate limits (`apps/api/src/index.ts`):** Per IP per minute in D1: `5` for register, bootstrap, password reset, and demo requests; `15` for login, Google auth, and public QR menu orders; `30` for token refresh and kiosk PIN checks; `60`–`600` for signed webhooks; and `300` as a global ceiling across all `/api/v1/*` endpoints. An `8,192`-entry in-memory hot-block cache stops repeated blocked bursts from writing to D1.

## Audit

`audit_logs` records actor, action, entity, before/after (redacted), IP (`cf-connecting-ip`) and time for: registration, business and branch changes, roles and permissions, staff, devices, products, stock movements, purchases, refunds, voids, shift close and approval, Z-readings, expenses, integrations, backups, support access, and every provider action.

## HTTP and CSRF

- Edge, web, and API responses set `Strict-Transport-Security`, `Content-Security-Policy` (`frame-ancestors 'none'`, `object-src 'none'`; `default-src 'none'; sandbox` on uploaded images), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Cross-Origin-Opener-Policy: same-origin-allow-popups`, and `Permissions-Policy`.
- Cookie-authenticated Next.js API routes enforce `Sec-Fetch-Site` and `Origin`/`Host` matching (`verifyCsrf`) on state-changing methods. CORS on the API Worker allows only origins in `ALLOWED_ORIGINS`.

## Known gaps

- No refresh-token binding to device fingerprint beyond `device_id`.
- Rate limits are per IP only; a botnet could spread login attempts. The per-account lockout covers that case for a single account.
- `CREDENTIALS_KEY` rotation needs a re-encryption script (`key_version` column is ready for it).


## Platform keys, Google sign-in and password resets

- Google, Brevo and HitPay secrets are encrypted with `CREDENTIALS_KEY` (AES-256-GCM) before they reach D1. The provider console and API never return them; they show the last four characters only. The audit log records which keys changed, not their values.
- Google sign-in uses the authorization code flow. The state parameter is signed with `JWT_SECRET` and expires in 10 minutes. The API checks the ID token's issuer, audience, expiry and `email_verified`. Provider staff cannot sign in with Google, so their authenticator requirement stays in force.
- Password reset tokens are 32 random bytes. Only their SHA-256 is stored. They expire in 30 minutes, work once, and a reset ends every session for that user. The forgot-password endpoint answers the same way whether or not the email exists.
- HitPay webhooks must carry a valid `Hitpay-Signature` (HMAC-SHA256 of the raw body with the salt, compared in constant time), and the amount must match the plan price. Completing a payment is idempotent.

## Provider Security Center (`/provider/security`)

- **Attack telemetry (`security_events`)**: Records L7 rate-limit floods (`rate_limit_flood`), password/2FA/PIN brute-force lockouts (`brute_force_lockout`, `totp_brute_force`, `pin_brute_force`), replayed refresh tokens (`token_reuse_attempt`), forged/non-HS256 JWTs (`malformed_jwt`), Next.js BFF CSRF blocks (`csrf_blocked`), invalid webhook HMACs (`webhook_bad_signature`), disguised non-image uploads (`malicious_upload`), and oversized payloads/URLs (`413`/`414`). Repeated hits from the same IP and event type aggregate into 5-minute buckets (`hit_count`) with per-isolate write throttling so DDoS bursts cannot bloat D1.
- **Vulnerability posture scanner**: `GET /api/v1/provider/security` computes a live `0–100` posture score checking `ALLOW_PROVIDER_BOOTSTRAP` status, provider staff 2FA enrollment, unblocked high-severity attacker IPs, locked accounts, external alert channels (Viber/Brevo), owner 2FA adoption, session hygiene, and D1 storage headroom.
- **One-click remediation**: `POST /api/v1/provider/security/fix` lets 2FA-verified provider admins block or unblock IPs (`blocked_ips`, enforced immediately with `403 ip_blocked` and protected against self-blocking), unlock locked-out accounts, revoke active sessions, permanently lock `/api/v1/auth/provider-bootstrap` via `platform_settings` (`security.bootstrap_disabled`), send 2FA reminder banners, and purge stale sessions. Every action writes to `audit_logs`.

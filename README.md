<p align="center"><img src="docs/brand/asensopro-logo-full.png" alt="AsensoPro, Sell Manage Grow" width="200"></p>

# AsensoPro

AsensoPro is a point of sale and business management platform built and maintained by **Precodes IT Solutions**. It runs retail stores, restaurants, cafes, salons, pharmacies and hotels from one system.

| | |
|---|---|
| Product | AsensoPro |
| Developer and owner | Precodes IT Solutions |
| Owner & Author | Jack Daniel Pineda |
| Contact / Viber | `09150652600` |
| Live platform | https://asensopro.pages.dev |
| Website | https://asensopro.com |
| Owner and staff dashboard | https://app.asensopro.com |
| API | https://api.asensopro.com |
| License | Proprietary — All Rights Reserved ([LICENSE](LICENSE)) |

Point of sale and business management software by Precodes IT Solutions, built for Philippine businesses. A sari-sari store can run it on one Android tablet with no printer. A restaurant chain can run it on many terminals across branches, with GrabFood and foodpanda orders in the same inbox.

Prices are in Philippine pesos and stored as integer centavos. Business dates follow Asia/Manila.

## What is in this repository today

Phases 1 to 3 of the build are here, plus the business-management features added since: the shared business rules, the database, the cloud API, the Flutter POS app, the Next.js dashboards with a web POS, staff and payroll, each business's own login page, the owner dashboard with taxes, and the public website.

| Part | Status | Location |
|---|---|---|
| Business rules (tax, SC/PWD, cart, payments, inventory ledger, shifts, licenses, sync rules, payroll, tax estimates, pricing, login link names) | Done, 56 tests, shared fixtures | `packages/core` |
| Database schema, 127 tables in 35 migrations | Done | `apps/api/migrations` |
| Cloud API on Cloudflare Workers + D1 + R2, about 300 endpoints | Done, 120 end-to-end tests | `apps/api` |
| CPAlly books: each business pastes its CPAlly API key once; every sale, void and refund is sent to CPAlly (VAT, invoice numbers, BIR) within a minute, with retries and no duplicates. Status on Taxes, Reports, Download data, X/Z readings and Expenses | Done, 9 tests against a stand-in CPAlly | `apps/api/src/accounting` |
| GrabFood and foodpanda integration layer (mock mode working, production blocked until official API access) | Done | `apps/api/src/integrations` |
| Flutter POS (app 0.5.1): standalone tablet, offline sales with payment inside the cart and no pop-ups (one tap on Exact or a bill), receipts with the business logo, Bluetooth printing and optional auto-print, shifts, stock, reports, cloud sync, backup, Forgot PIN, Help, Filipino cashier screens | Built and tested (68 tests). Windows installer and Android APKs on the download page | `apps/pos` |
| Next.js dashboards: Provider, Owner, Branch Manager, staff "My work", web POS, business login pages | Production build passes; 9 tests including an alignment check of all business types against the web menu and tablet tabs | `apps/web` |
| Public website for asensopro.online: home page plus English and Filipino pages per business type, sitemap, robots.txt, llms.txt and schema.org data (`npm run site:generate`) | Done | `apps/site` |

[docs/roadmap.md](docs/roadmap.md) maps every PRD section to what exists and what does not.

## Repository layout

```
packages/core/            Business rules shared by every platform (TypeScript, no dependencies)
  src/money.ts            Centavo arithmetic, rounding, allocation
  src/cart.ts             VAT, Senior Citizen / PWD, line and order discounts
  src/payments.ts         Split payments, change, GCash/Maya reference rules
  src/inventory.ts        Ledger movement rules, availability, recipe deduction
  src/shift.ts            Expected cash and discrepancy
  src/license.ts          Ed25519-signed offline license tokens
  src/sync.ts             Ownership model, conflict rule, retry backoff
  src/orders.ts           Delivery order statuses and stock timing
  src/permissions.ts      Permission catalogue and system roles
apps/web/                 Next.js dashboards and web POS
apps/pos/                 Flutter POS app (Android, iOS, Windows, macOS, Linux)
apps/api/                 Cloudflare Worker
  migrations/             D1 / SQLite schema and seed data
  src/routes/             One file per API area
  src/integrations/       Connector interface, mock/GrabFood/foodpanda connectors, order processing
  test/                   End-to-end tests against real SQLite
scripts/                  Seed and secret generation
docs/                     Architecture, API, database, sync, tax, security, deployment, integrations
```

## Running it locally

Requirements: Node.js 22.5 or newer (the tests use the built-in `node:sqlite` module).

```bash
npm install
npm test            # core rules + API end-to-end tests
npm run typecheck
```

The POS app has its own build steps in [docs/pos-app.md](docs/pos-app.md). The dashboards are in [docs/web-dashboards.md](docs/web-dashboards.md).

To run the API locally with Wrangler:

```bash
cd apps/api
npx wrangler d1 create precodes-pos          # once; copy the database_id into wrangler.toml
npm run db:migrate:local
npx tsx ../../scripts/gen-keys.ts > .dev.vars  # local secrets, never committed
npm run dev                                   # http://localhost:8787
```

[docs/deployment.md](docs/deployment.md) covers production setup.

## Documentation

| Document | What it covers |
|---|---|
| [docs/web-dashboards.md](docs/web-dashboards.md) | Next.js dashboards: running, security model, who sees what, every page |
| [docs/pos-app.md](docs/pos-app.md) | Flutter POS: build steps, screens, offline behaviour, printing, upgrade to cloud |
| [docs/architecture.md](docs/architecture.md) | Components, deployment modes A to E, data ownership per entity, D1 constraints |
| [docs/api.md](docs/api.md) | Every endpoint, request and response fields, error codes |
| [docs/database.md](docs/database.md) | Tables, conventions, constraints that protect money and stock |
| [docs/offline-sync.md](docs/offline-sync.md) | How a device works offline and syncs without losing or duplicating data |
| [docs/tax-and-discounts.md](docs/tax-and-discounts.md) | VAT and SC/PWD math with worked examples, BIR position |
| [docs/licensing.md](docs/licensing.md) | License keys, plans, limits, offline authorization |
| [docs/security.md](docs/security.md) | Tenant isolation, auth, 2FA, credential storage, audit |
| [docs/integrations/overview.md](docs/integrations/overview.md) | Delivery integration layer and order inbox |
| [docs/integrations/grabfood.md](docs/integrations/grabfood.md) | GrabFood activation checklist |
| [docs/integrations/foodpanda.md](docs/integrations/foodpanda.md) | foodpanda activation checklist |
| [docs/deployment.md](docs/deployment.md) | Cloudflare setup, secrets, migrations, cron |
| [docs/testing.md](docs/testing.md) | What the tests prove, mapped to PRD section 33 |
| [docs/guides/cpally.md](docs/guides/cpally.md) | For owners: connect CPAlly once; every sale, void and refund goes to the CPAlly books (VAT, BIR); Verified or not; what to do when something fails |
| [docs/guides/digital-menu.md](docs/guides/digital-menu.md) | QR menu at the counter or on tables, order codes, pay first at the cashier, anti-fake-order rules |
| [docs/guides/scale-palista-packs.md](docs/guides/scale-palista-packs.md) | Weighing scale on app and web, palista on the app, packs (sack, tray, case) |
| [docs/guides/quotations-and-events.md](docs/guides/quotations-and-events.md) | Quotations customers accept online, event calendar, booking deposits |
| [docs/guides/deposits-and-memberships.md](docs/guides/deposits-and-memberships.md) | Gallon and tank deposits, gym memberships, passes, check-in |
| [docs/guides/job-orders-and-codes.md](docs/guides/job-orders-and-codes.md) | Job orders, claim stubs with QR, deposits at pick-up, Scan, public status page |
| [docs/guides/business-types-and-gaps.md](docs/guides/business-types-and-gaps.md) | Every business type, what it gets, exports, palista, today's prices, selling by weight, and what is still missing |
| [docs/guides/plans-and-features.md](docs/guides/plans-and-features.md) | Plans, add-ons, changing plan, feature switches, sign-up steps |
| [docs/guides/admin-console.md](docs/guides/admin-console.md) | For Precodes: every admin screen, business details, demo requests, ticket replies, team |
| [docs/guides/staff-and-payroll.md](docs/guides/staff-and-payroll.md) | For owners: staff accounts and passwords, schedules, time in and out, DTR, leave, payroll, payslips, My work for staff |
| [docs/guides/business-login-link.md](docs/guides/business-login-link.md) | Each business's own staff login page, link name, logo and colors, and who signs in where |
| [docs/guides/owner-insights-and-tax.md](docs/guides/owner-insights-and-tax.md) | For owners: live dashboard and how each number is worked out, expense tracker, price calculator, taxes page |
| [apps/site/README.md](apps/site/README.md) | The public website: sections, the invoice printer, what to replace before going live |
| [docs/guides/staff-access.md](docs/guides/staff-access.md) | For owners: dragging features on or off for each cashier and staff member |
| [docs/guides/business-builder.md](docs/guides/business-builder.md) | For Precodes: switching features per business, arranging tablet tabs, white label and templates |
| [docs/guides/platform-setup.md](docs/guides/platform-setup.md) | For Precodes: entering Google, Brevo and HitPay keys in the provider console |
| [docs/cloudflare-free-tier.md](docs/cloudflare-free-tier.md) | Free plan limits, what the code does to stay under them, and when to upgrade |
| [docs/brand.md](docs/brand.md) | Logo files, colors, tagline and where each asset is used |
| [CHANGELOG.md](CHANGELOG.md) | What changed in each release, newest first |
| [docs/guides/products-and-stock.md](docs/guides/products-and-stock.md) | For owners: importing products, photos, sizes and add-ons, receiving deliveries, counting stock, examples by business type |
| [docs/guides/industry-modules.md](docs/guides/industry-modules.md) | For owners: tables, kitchen tickets, split bills, salon bookings, pharmacy batches and Rx, hotel stays |
| [docs/roadmap.md](docs/roadmap.md) | PRD coverage and the next phases |

## Security architecture and attack defenses

AsensoPro layers network, edge, application, cryptographic, and database controls across Cloudflare Pages (`apps/site/_worker.js`), the Next.js BFF Worker (`apps/web`), the Cloudflare API Worker (`apps/api`), Cloudflare D1, and the offline Flutter POS client (`apps/pos`).

### Defense matrix by attack and scenario

| Attack / Scenario | Implemented Defense | Where It Runs |
|---|---|---|
| **Volumetric L3/L4 DDoS** (SYN/UDP floods, amplification) | Absorbed by Cloudflare Anycast edge before reaching Workers; internal traffic between Pages, `asensopro-app`, and `asensopro-api` travels over private Cloudflare Service Bindings (`env.APP`, `env.API`). | Cloudflare network & `wrangler.toml` |
| **Layer-7 HTTP Flood / DDoS** (rapid requests against login, sign-up, forms, or API) | Two-tier rate limiting: (1) Zero-DB in-memory isolate shield in `apps/site/_worker.js` (`8/min` on registration/password/demo forms, `20/min` on auth POSTs, `300/min` general dynamic routes per IP, bounded to `8,192` keys); (2) D1 per-minute counters in `apps/api/src/index.ts` (`5/min` register/password/demo, `15/min` login/QR menu orders, `30/min` refresh/kiosk, `300/min` global API ceiling) backed by an `8,192`-entry in-memory hot-block cache so repeated blocked bursts perform zero D1 writes. Cron prunes expired buckets every 5 minutes. | `apps/site/_worker.js`, `apps/api/src/index.ts` |
| **Payload Bomb / Memory Exhaustion DoS** (megabyte JSON or form bodies, oversized URLs) | Pre-body `Content-Length` checks reject requests over `32 KB` on auth routes and `6 MB` on general API/upload routes with `413 Payload Too Large` before buffering; `readJson()` enforces a `1 MB` JSON limit; URLs over `4,096` characters return `414 URI Too Long`. | `apps/site/_worker.js`, `apps/web/lib/session.ts`, `apps/api/src/http.ts` |
| **IP Spoofing (`X-Forwarded-For` forgery)** (bypassing rate limits or faking audit IPs) | `clientIp()` trusts Cloudflare's edge-injected `cf-connecting-ip` header in production and ignores client-supplied `X-Forwarded-For` headers. | `apps/web/lib/session.ts`, `apps/api/src/index.ts` |
| **Credential Stuffing, Password, 2FA & Kiosk PIN Brute Force** | Passwords and PINs hashed with `PBKDF2-HMAC-SHA256` (`100,000` iterations, 16-byte random salt, bounded iteration check `10,000..1,000,000`). Unknown emails run a dummy PBKDF2 hash to prevent timing enumeration. 5 wrong passwords, 5 wrong TOTP 2FA codes, or 5 wrong 4-digit Kiosk PINs lock the account for 15 minutes (`locked_until`). | `apps/api/src/crypto.ts`, `apps/api/src/routes/auth.ts`, `apps/api/src/routes/kiosk.ts`, `apps/pos/lib/data/crypto_util.dart` |
| **Cross-Site Scripting (XSS) & Token Theft** | Access (`15 min` HS256 JWT) and refresh (`30 day` single-use token) live exclusively in `httpOnly`, `Secure`, `SameSite=Lax` cookies via the Next.js BFF (`pc_access`, `pc_refresh`) and never enter `localStorage` or client JS. Strict `Content-Security-Policy` (`default-src 'self'`, `object-src 'none'`, `frame-ancestors 'none'`) enforced on edge and web responses. | `apps/web/lib/session.ts`, `apps/web/next.config.ts`, `apps/site/_worker.js` |
| **Malicious / Polyglot Image Upload XSS** (HTML/SVG/JS disguised as `.png`/`.jpg`) | Uploads inspect magic-byte signatures (`PNG`, `JPEG`, `WebP` only, `2 MB` max) and serve images with `Content-Security-Policy: default-src 'none'; sandbox` and `X-Content-Type-Options: nosniff`. SQLite device backups verify `SHA-256` checksums and the `SQLite format 3` header. | `apps/api/src/routes/media.ts`, `apps/api/src/routes/menu.ts`, `apps/api/src/routes/system.ts` |
| **Cross-Site Request Forgery (CSRF)** | State-changing requests (`POST`, `PUT`, `PATCH`, `DELETE`) on Next.js cookie routes enforce Fetch Metadata (`Sec-Fetch-Site !== "cross-site"`) and exact `Origin` vs `Host` matching (`403 csrf_blocked`), paired with `SameSite=Lax` cookies. | `apps/web/lib/session.ts`, `apps/web/app/api/**` |
| **Clickjacking & MIME Sniffing** | Every edge, web, and API response sets `X-Frame-Options: DENY`, `Content-Security-Policy: frame-ancestors 'none'`, `X-Content-Type-Options: nosniff`, `Strict-Transport-Security` (`1 year` + `includeSubDomains; preload`), `Cross-Origin-Opener-Policy: same-origin-allow-popups`, and `Permissions-Policy` restricting geolocation, microphone, and payment APIs. | `apps/site/_worker.js`, `apps/web/next.config.ts`, `apps/api/src/index.ts` |
| **JWT Tampering & Session Replay** | `verifyJwt()` enforces `header.alg === "HS256"`, validates claim types (`sub`, `sid`, `exp`), and returns `401` on malformed base64/JSON. Refresh tokens store only `SHA-256` hashes compared with `timingSafeEqual`, rotate on every use, verify `users.status === 'active'`, and revoke the D1 session on logout even if the 15-minute access cookie already expired. | `apps/api/src/crypto.ts`, `apps/api/src/routes/auth.ts` |
| **SQL Injection & Malformed Input** | 100% parameterized SQLite/D1 queries (`?` bindings) across all routes plus strict schema/type/length validators (`v.str`, `v.int`, `v.num`, `v.oneOf`, `v.email`). | `apps/api/src/db.ts`, `apps/api/src/http.ts`, `apps/api/src/routes/*` |
| **Cross-Tenant Data Access (IDOR) & Privilege Escalation** | `tenantId` is derived strictly from the verified session, never from request parameters. Tenant queries filter by `WHERE id = ? AND tenant_id = ?` (returning `404` across tenants) and branch access runs through `assertBranch()` / `branchFilter()`. Provider Admin routes require mandatory `RFC 6238` TOTP 2FA (`requireProvider`). | `apps/api/src/context.ts` |
| **Database / Secret Leak at Rest** | Third-party credentials (Google OAuth, HitPay, Brevo, Viber, TOTP secrets) are encrypted at rest with `AES-256-GCM` (`CREDENTIALS_KEY` + random 12-byte IV) and never returned in API responses. `redact()` strips passwords, tokens, keys, and PINs before writing `audit_logs`, `sync_logs`, or `integration_logs`. Payment cards accept only the last 4 digits. | `apps/api/src/crypto.ts`, `apps/api/src/audit.ts`, `apps/api/src/routes/platform.ts` |
| **Forged Payment & Alert Webhooks** | HitPay, Viber, and delivery webhooks verify `HMAC-SHA256` signatures over the raw body using constant-time `timingSafeEqual` before processing. HitPay checks exact centavo amounts and claims payments atomically so replayed webhooks cannot issue duplicate licenses. | `apps/api/src/routes/billing.ts`, `apps/api/src/routes/provider-suite.ts`, `apps/api/src/integrations/service.ts` |
| **Offline POS License Tampering** | Cloud-issued license tokens are signed with asymmetric `Ed25519` (`LICENSE_PRIVATE_JWK`); offline tablets verify signatures using only the embedded `Ed25519` public key and cannot mint or extend licenses locally. Rolling the device clock backward past the last server timestamp restricts selling. | `packages/core/src/license.ts`, `apps/pos/lib/data/crypto_util.dart`, `apps/pos/lib/sync/sync_service.dart` |
| **Desktop & Tablet POS Privilege Escalation / Local Tampering** | Offline PIN sign-in and manager approval enforce a SQLite-persisted 5-attempt / 15-minute lockout (`authenticatePin`) that survives app restarts. Cashiers cannot edit business/TIN details, create/remove staff, disconnect cloud sync, or restore backups (owner PIN required). Exported `.sqlite` backups scrub `access_token` and `refresh_token` + `VACUUM` before hashing (`SHA-256`), and `ApiClient` blocks cleartext `http://` outside localhost. | `apps/pos/lib/app_state.dart`, `apps/pos/lib/ui/screens/settings_screen.dart`, `apps/pos/lib/data/store.dart`, `apps/pos/lib/sync/api_client.dart` |
| **Source Code Exposure & Binary Reverse Engineering** | Cloud backend (`apps/api`, `apps/web`) runs exclusively inside Cloudflare Workers; server code and secrets (`JWT_SECRET`, `CREDENTIALS_KEY`, `LICENSE_PRIVATE_JWK`) never reach browsers or devices. Desktop/mobile POS releases compile Dart Ahead-of-Time (AOT) into native machine code with `--obfuscate --split-debug-info` (`scripts/build-pos-release.ps1`) and verify server-side rules on every cloud sync. | Cloudflare Workers, `scripts/build-pos-release.ps1` |
| **Admin Security Center & One-Click Remediation** | Real-time attack telemetry (`security_events`, aggregated per 5-minute window to avoid D1 write floods), active edge/API IP blocklist (`blocked_ips` returning `403 ip_blocked`), live vulnerability posture scanner (`0–100` score), and one-click fixes (`Block IP 24h / Forever`, `Unblock IP`, `Unlock Account`, `Revoke Sessions`, `Lock Provider Bootstrap`, `Purge Stale Sessions`, `Send 2FA Reminder`) inside `/provider/security`. | `apps/api/src/security-center.ts`, `apps/web/app/provider/security/page.tsx`, `apps/api/migrations/0023_security_center.sql` |

Run `npm test` (specifically `apps/api/test/security.test.ts` and `apps/api/test/api.test.ts`) to execute automated simulations covering JWT tampering, TOTP/PIN brute-force lockouts, SQL injection payloads, polyglot uploads, cross-tenant IDOR, and L7 burst/payload DoS shields.

## Compliance statements

- AsensoPro is not accredited by the BIR. The system records the data the BIR usually asks for (document sequences, electronic journal, X/Z readings, grand total, SC/PWD details), but accreditation needs an application to the BIR and review by a Philippine tax professional.
- GCash and Maya payments are recorded manually: the cashier types the reference number from the customer's app. The system does not confirm the payment with GCash or Maya.
- GrabFood and foodpanda production connections need official API access from each platform. Until then both connectors refuse production mode, and test orders are labelled as tests.

## License & Ownership

Copyright (c) 2026 **Precodes IT Solutions** and **Jack Daniel Pineda** (`09150652600`). **All Rights Reserved.**

This repository and all of its source code, database schemas, user interfaces, cloud workers, and desktop/mobile applications are proprietary software owned exclusively by Precodes IT Solutions and Jack Daniel Pineda. Unauthorized copying, hosting, modification, rebranding, redistribution, or commercial/non-commercial use without a signed license agreement is strictly prohibited. See [LICENSE](LICENSE) for full legal terms.

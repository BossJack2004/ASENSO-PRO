<p align="center"><img src="docs/brand/asensopro-logo-full.png" alt="AsensoPro, Sell Manage Grow" width="200"></p>

# AsensoPro

AsensoPro is a point of sale and business management platform built and maintained by **Precodes IT Solutions**. It runs retail stores, restaurants, cafes, salons, pharmacies and hotels from one system.

| | |
|---|---|
| Product | AsensoPro |
| Developer and owner | Precodes IT Solutions |
| Website | https://asensopro.com |
| Owner and staff dashboard | https://app.asensopro.com |
| API | https://api.asensopro.com |

Point of sale and business management software by Precodes IT Solutions, built for Philippine businesses. A sari-sari store can run it on one Android tablet with no printer. A restaurant chain can run it on many terminals across branches, with GrabFood and foodpanda orders in the same inbox.

Prices are in Philippine pesos and stored as integer centavos. Business dates follow Asia/Manila.

## What is in this repository today

Phases 1 to 3 of the build are here, plus the business-management features added since: the shared business rules, the database, the cloud API, the Flutter POS app, the Next.js dashboards with a web POS, staff and payroll, each business's own login page, the owner dashboard with taxes, and the public website.

| Part | Status | Location |
|---|---|---|
| Business rules (tax, SC/PWD, cart, payments, inventory ledger, shifts, licenses, sync rules, payroll, tax estimates, pricing, login link names) | Done, 48 tests, shared fixtures | `packages/core` |
| Database schema, 102 tables in 13 migrations | Done | `apps/api/migrations` |
| Cloud API on Cloudflare Workers + D1 + R2, about 300 endpoints | Done, 77 end-to-end tests | `apps/api` |
| GrabFood and foodpanda integration layer (mock mode working, production blocked until official API access) | Done | `apps/api/src/integrations` |
| Flutter POS: standalone tablet, offline sales, receipts, shifts, stock, reports, cloud sync, backup | Written, not yet compiled (no Flutter SDK in the build environment) | `apps/pos` |
| Next.js dashboards: Provider, Owner, Branch Manager, staff "My work", web POS, business login pages | Written, not yet built (no Next.js install in the build environment); syntax and API routes checked, screens checked in a preview harness | `apps/web` |
| Public website for asensopro.com (one static page) | Done | `apps/site` |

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

## Compliance statements

- AsensoPro is not accredited by the BIR. The system records the data the BIR usually asks for (document sequences, electronic journal, X/Z readings, grand total, SC/PWD details), but accreditation needs an application to the BIR and review by a Philippine tax professional.
- GCash and Maya payments are recorded manually: the cashier types the reference number from the customer's app. The system does not confirm the payment with GCash or Maya.
- GrabFood and foodpanda production connections need official API access from each platform. Until then both connectors refuse production mode, and test orders are labelled as tests.

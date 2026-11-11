# Architecture

## Components

```
                 ┌───────────────────────────── Cloudflare ─────────────────────────────┐
 Android / iOS   │                                                                      │
 Flutter POS ────┤                                                                      │
 (SQLite)        │   Worker: apps/api  ──── D1 (shared business records)                │
                 │        │   │                                                         │
 Desktop POS ────┤        │   └──────────── R2 (device backups, attachments)            │
 Win/mac/Linux   │        │                                                             │
 (SQLite)        │        └─ cron every 5 min: integration retries, license expiry      │
                 │                                                                      │
 Next.js web ────┤   /api/v1/integrations/webhooks/:platform/:env  ◄── GrabFood,        │
 dashboards/POS  │                                                      foodpanda       │
                 └──────────────────────────────────────────────────────────────────────┘
```

Every client runs the same rules from `packages/core`. The Flutter apps will port that package to Dart and run its test cases as fixtures, so a ₱112.00 coffee with a senior discount costs ₱80.00 on every platform. The API recomputes every sale with the TypeScript version and rejects a sale whose device total differs (`422 total_mismatch`).

## Modules

The PRD lists 20 modules (section 3.6). This is where each one lives.

| Module | Code |
|---|---|
| Authentication and authorization | `routes/auth.ts`, `context.ts`, `crypto.ts`, `totp.ts`, `core/permissions.ts` |
| Business and tenant management | `routes/auth.ts` (register), `routes/org.ts` |
| Licensing and subscription | `routes/licensing.ts`, `routes/provider.ts`, `core/license.ts` |
| Branch management | `routes/org.ts` |
| POS and sales | `routes/sales.ts`, `core/cart.ts` |
| Product and inventory | `routes/catalog.ts`, `routes/inventory.ts`, `ledger.ts`, `core/inventory.ts` |
| Payment management | `core/payments.ts`, `sale_payments` table |
| Cash drawer and shifts | `routes/sales.ts` (shifts), `core/shift.ts` |
| Customer management | `routes/catalog.ts` |
| Supplier and purchasing | `routes/catalog.ts`, `routes/inventory.ts` |
| Offline synchronization | `routes/sync.ts`, `core/sync.ts` |
| Receipt and printing | Receipt data and reprint log on the API; printing lives in the POS apps |
| Reporting and analytics | `routes/reports.ts` |
| Delivery integration layer | `integrations/types.ts`, `integrations/service.ts` |
| GrabFood connector | `integrations/connectors.ts` |
| foodpanda connector | `integrations/connectors.ts` |
| Provider administration | `routes/provider.ts` |
| Audit and security | `audit_logs`, `context.ts` (`auditStmt`), `crypto.ts` (`redact`) |
| Backup and restore | `routes/system.ts` |
| Support and diagnostics | `routes/system.ts` |

## Deployment modes

The five modes in PRD section 2.5 are settings on one business, stored in `businesses.deployment_mode`. Changing mode does not move or convert data.

| Mode | What changes |
|---|---|
| A. Standalone Android tablet | One device, local SQLite is the only copy. The app warns that losing the tablet loses the data unless the owner backs up or turns on sync. |
| B. Tablet with optional hardware | Same as A, plus printer, scanner or cash drawer drivers in the app. Checkout never waits on hardware. |
| C. Desktop POS | Same rules on Windows, macOS or Linux. |
| D. Multi-terminal | Several registered devices in one branch. Each keeps its own document sequence (`SI-T01-…`, `SI-T02-…`) so they never collide offline. |
| E. Multi-branch cloud | Branches, consolidated reports, delivery integrations. |

Moving from A to E: the owner registers the tablet with the cloud (`POST /api/v1/devices`), the tablet pushes its local history through `/sync/push`, and later devices pull it with `/sync/pull?since=0`. The tablet's UUIDs and document numbers stay the same, so historical receipts keep their numbers.

## Data ownership

PRD section 3.4 asks for ownership, sync direction and conflict handling for every entity.

| Entity | Created by | Sync direction | Conflict rule |
|---|---|---|---|
| Sales, sale items, payments, discounts | Device | Device → cloud | Append-only. Idempotency key; second copy is `duplicate`. |
| Refunds, voids | Device or dashboard | Device → cloud | Append-only. Idempotency key. Over-refunding is refused. |
| Shifts, cash movements | Device | Device → cloud | Append-only. Shift close is accepted once. |
| Inventory ledger rows | Device, dashboard, webhooks | Device → cloud | Append-only. `dedupe_key` unique per tenant. |
| On-hand stock | Computed | Cloud → device | Never edited. Recomputed from the ledger. Devices show it as "last synced". |
| Products, categories, prices | Dashboard (or device) | Both | Versioned. Edit must carry the version it started from. Stale edit: server keeps its copy, device's attempt goes to `sync_logs`. |
| Customers | Device or dashboard | Both | Created with device UUID. Edits versioned like products. |
| Users, roles, permissions | Dashboard | Cloud → device | Cloud only. Devices receive PIN hashes for offline cashier sign-in. |
| Business settings, tax config | Dashboard | Cloud → device | Cloud only. |
| Licenses | Provider | Cloud → device | Signed token. Device cannot alter it. |
| External orders | Webhook | Cloud → device | One row per platform order ID. Status only moves forward. |
| Z-readings | Device or dashboard | Device → cloud | Once per device per business date (unique index). |

## Working within D1

D1 is SQLite run by Cloudflare. It is not a multi-region Postgres, and the code is written around three of its properties:

1. **No interactive transactions.** You cannot `BEGIN`, read, decide, then write. The API reads what it needs first, then sends every write for one operation in a single `db.batch()`, which D1 commits atomically. A sale, its items, payments, discounts, cash movement, ledger rows, document sequence and journal entry commit together or not at all.
2. **Races are caught by constraints, not locks.** Two requests for the same sale both pass the "already exists?" read. The second batch then fails on `UNIQUE (tenant_id, idempotency_key)`, and the API returns the first sale as a duplicate. The same pattern guards license activation (`WHERE status = 'unused'`), Z-readings, webhooks and ledger rows.
3. **Single writer per database.** Writes are serialized. Batches are kept small (one business operation each), and long work such as integration retries runs in the cron handler.

Stock on hand (`inventory.on_hand`) is a cache. Every ledger write is followed in the same batch by a statement that sets `on_hand` to `SUM(quantity)` from the ledger. Incrementing would double-count when a duplicate ledger row is skipped by `INSERT OR IGNORE`; recomputing cannot.

## Request flow

1. `index.ts` applies per-IP rate limits to login, registration and webhooks.
2. `loadAuth` verifies the access token, then reads session, user, tenant, device and permissions from D1. Permissions are read on every request, so a revoked role or device stops working immediately.
3. The route calls `requireTenant(ctx, "permission")` or `requireProvider(...)`. Tenant routes always filter by `ctx.auth.tenantId`; nothing comes from the request body.
4. Branch-scoped routes call `assertBranch`, which checks the branch belongs to the tenant and the user is assigned to it.
5. Writes go out in one batch with an `audit_logs` row.

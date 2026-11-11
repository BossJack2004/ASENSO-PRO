# Offline operation and sync

The rule from PRD section 35: never lose a completed or pending transaction, and never record one twice. This document is the contract the Flutter apps must follow. The server side is in `apps/api/src/routes/sync.ts`; shared rules are in `packages/core/src/sync.ts`.

## On the device

### Local database

Each POS device keeps a SQLite file with the same table shapes as `apps/api/migrations/0001_init.sql` for the tables it uses: products, categories, variants, modifiers, recipes, customers, sales and their children, held orders, shifts, cash movements, inventory ledger, receipt sequences, journal entries. It adds one table of its own:

```sql
CREATE TABLE pending_ops (
  idempotency_key TEXT PRIMARY KEY,
  entity TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  base_version INTEGER,
  payload TEXT NOT NULL,
  created_at TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL,            -- pending | syncing | failed | requires_attention
  last_error TEXT,
  next_attempt_at TEXT
);
```

### Completing a sale offline

In one local SQLite transaction:

1. Take the next number from `receipt_sequences` for this device (`SI-T01-00000042`). The number is used even if the app crashes after this point; numbers are never reused.
2. Insert the sale, items, payments, discounts, cash movement and ledger rows with UUIDs generated on the device.
3. Append the journal entry.
4. Insert one `pending_ops` row: `entity = 'sale'`, `idempotency_key = 'sale:' + saleId`, payload = what `POST /api/v1/sales` expects.

Then show the receipt. Checkout never waits for the network or a printer.

Because all of this is one transaction, a power cut leaves either the whole sale and its pending op, or neither.

### Sending pending work

The sync loop runs when the app starts, when connectivity returns, every 60 seconds while online, and when the cashier taps Sync.

```
ops = SELECT * FROM pending_ops
      WHERE status IN ('pending','failed') AND (next_attempt_at IS NULL OR next_attempt_at <= now)
      ORDER BY created_at LIMIT 100
mark them 'syncing'
POST /api/v1/sync/push { deviceId, operations: ops }
for each result:
  applied | duplicate | conflict  → DELETE the pending op   (safeToClearLocal)
  rejected, retryable             → afterFailure(): attempts+1, backoff, status 'failed'
  rejected, not retryable         → status 'requires_attention'; show it on the sync screen
any op not in the results        → back to 'pending'
network error / timeout          → all back to 'pending'
```

Rules:

- Delete a pending op only after the server answered `applied`, `duplicate` or `conflict` for that key. A timeout is not an answer.
- `syncing` rows found at startup are reset to `pending`. The server's idempotency check makes resending safe.
- Order matters. A refund must not be sent before its sale. The server stops processing a batch at the first retryable failure of an append-only operation and returns results only up to that point.
- After 12 failed attempts (`MAX_AUTOMATIC_ATTEMPTS`) the op moves to `requires_attention`. It stays on the device. Nothing deletes it except a successful push.
- Backoff: 5 s × 2^attempts with jitter, capped at 30 minutes (`nextRetryDelayMs`).

### Status shown to the cashier

| Status | Meaning |
|---|---|
| Synced | No pending ops. |
| Pending | Ops waiting; device is offline or between runs. |
| Syncing | A push is in flight. |
| Failed | Last attempt failed; will retry automatically. |
| Requires Attention | The server refused an op. A manager must look at it (e.g. sale made after the license was suspended). |

### Pulling cloud data

```
GET /api/v1/sync/pull?since=<cursor>&branchId=<branch>
```

- First run, restore, or a new device: `since=0` returns everything (products, categories, customers, variants, modifiers, recipes, business tax settings, branch inventory, staff PIN hashes).
- After that, pass the `cursor` from the previous response. Only rows changed since then are returned. `deletedProductIds` lists hard-deleted products.
- Store the new cursor only after the pulled rows are written locally.
- Sizes, add-ons, recipes and photo lists come with their product. `optionProductIds` is `null` on a full pull (replace everything) or the list of products whose options to replace. A product with an unsent local option edit keeps the local version until the server answers.

### Photos

Photos do not go through `/sync/push`. After each push and pull the app:

1. uploads photos taken on the device (`POST /products/:id/images?id=<local id>`) once the product itself is on the server; the local id makes a repeated upload a no-op;
2. deletes photos removed on the device;
3. downloads photos listed by the pull that the device does not have yet.

A photo failure never blocks sales data.

### Stock while offline

With several devices offline, none of them knows the true stock. PRD 13.6 asks the app not to pretend otherwise:

- Show the last-synced quantity with its timestamp ("18 as of 2:14 PM").
- Subtract the device's own unsynced sales locally so the cashier sees a sensible number.
- Never block a sale because local stock says zero, unless the owner turned on a "block sales at zero stock" setting.
- After reconnecting, the server ledger is the truth. Stock can go negative if two devices sold the last unit; the inventory screen flags negatives for a count.

### Licenses offline

The device stores the license token from device registration or the last heartbeat, verifies it with the public key, and calls `evaluateLicense(payload, now, lastServerContact)`:

- `full`: sell normally.
- `grace`: sell, show a banner asking to connect or renew.
- `restricted`: block new sales. History, reports, backup and sync still work. Pending ops are kept and keep syncing.

The server applies the same rule using the sale's `localCreatedAt`, so a sale made legitimately offline before a suspension is accepted when it syncs later.

## On the server

`POST /api/v1/sync/push` does not have its own business logic. For each op it builds the matching API request (`sale` → `POST /api/v1/sales`, `refund` → `POST /api/v1/sales/:id/refunds`, and so on) and runs it through the same router, with the same permissions and validation as an online request. The mapping is the `route()` function in `sync.ts`.

Results:

| HTTP result of the inner request | Sync result |
|---|---|
| 2xx | `applied`, or `duplicate` if the route reported one |
| 409 on a product edit with a newer server version | `conflict`; server copy kept, device payload saved in `sync_logs` |
| 409 `*_not_synced` (shift, customer or product not on server yet) | `rejected`, retryable |
| 5xx, 429 | `rejected`, retryable |
| other 4xx | `rejected`, not retryable |

Every `applied`, `duplicate` and `conflict` is recorded in `sync_queue` by idempotency key, so the same op sent again a week later still returns `duplicate`.

## Tests

`apps/api/test/api.test.ts`, test "offline sync push", covers: first push applied, same push again duplicate, stock moved once, a sale whose shift is missing returns retryable and stops the batch.

## Industry entities

Push accepts `table`, `kitchen_ticket` (append-only) and `kitchen_ticket_status`. When a payload has no branchId, the server uses the device's registered branch. Pull returns the branch's tables.


## Closing bookings and stays from the tablet

Push also accepts `stay_checkout` (entity ID is the stay, payload `{ saleId }`) and `appointment_status` (entity ID is the appointment, payload `{ status }`). The tablet queues them right after the folio or service sale, so they always replay after the sale they depend on.


## Business settings on incremental pulls

Pull includes `business` (modules, tablet layout, brand, industry) on a full pull and whenever the business changed since the cursor: the Business Builder and the owner's Settings both write a `business` change-feed entry. Before 0.13.0 it came only on a full pull, so module changes did not reach tablets until they were re-synced from scratch.


## Staff access on tablets

Pull sends each staff member's effective permissions after the owner's per-person changes, marked `exact: true`. The tablet stores these staff with role `custom` and uses the list as is, so a removed permission is also removed for offline PIN sign-in.

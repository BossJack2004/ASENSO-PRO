# API reference

Base path `/api/v1`. JSON in and out. Money is integer centavos. Timestamps are ISO-8601 UTC. Report date filters (`from`, `to`) are Manila dates, `YYYY-MM-DD`.

## Authentication

Send `Authorization: Bearer <accessToken>`. Access tokens last 15 minutes. Refresh tokens last 30 days and work once: `POST /auth/refresh` returns a new pair and ends the old one. Presenting a used refresh token ends the session.

Tokens issued with a `deviceId` stop working the moment that device is revoked.

## Errors

```json
{ "error": { "code": "forbidden", "message": "missing permission reports.financial", "details": null } }
```

| Status | `code` | When |
|---|---|---|
| 400 | `bad_request` | Validation failed. `message` names the field. |
| 401 | `unauthorized`, `totp_required` | No token, expired token, revoked session or device, wrong password. |
| 403 | `forbidden` | Missing permission, wrong branch, plan limit reached, license blocks the action. |
| 404 | `not_found` | Does not exist, or belongs to another tenant. The API does not say which. |
| 409 | `conflict`, `shift_not_synced`, `customer_not_synced`, `product_not_synced` | Duplicate, stale version, wrong state, missing dependency. |
| 422 | `total_mismatch` | Device total differs from the server's calculation. `details.serverTotals` has the server's numbers. |
| 429 | `rate_limited` | Per-IP limit on login, register, refresh, webhooks. |

## Permissions

The full list is in `packages/core/src/permissions.ts`. System roles:

- **Owner**: everything.
- **Branch Manager**: branch operations, approvals, branch reports, delivery orders. No business settings, subscriptions, integrations setup or financial reports.
- **Cashier**: sell, apply permitted discounts, hold orders, see own sales, request refunds, run shifts, X-reading.

Custom roles pick from the same list. Only an owner can grant `business.manage`, `roles.manage`, `subscriptions.manage`, `integrations.manage`, `backups.manage`.

---

## Auth

| Method | Path | Auth | Notes |
|---|---|---|---|
| POST | `/auth/register` | none | Onboarding: creates tenant, business, owner, Main branch, roles, license, subscription. |
| POST | `/auth/login` | none | `{ email, password, deviceId?, totpCode? }`. 5 failures lock the account for 15 minutes. |
| POST | `/auth/refresh` | none | `{ refreshToken }` |
| POST | `/auth/logout` | any | Ends the current session. |
| GET | `/auth/me` | any | User, permissions, branches. |
| POST | `/auth/2fa/setup` | any | Returns `secret`, `otpauth` URI and an encrypted `pending` value. |
| POST | `/auth/2fa/enable` | any | `{ pending, code }` saves 2FA once the code matches. |
| POST | `/auth/provider-bootstrap` | none | Creates the first provider admin. Works only when `ALLOW_PROVIDER_BOOTSTRAP=1` and no provider user exists. |

`POST /auth/register`:

```json
{
  "email": "owner@nena.ph",
  "password": "at least 8 characters",
  "businessName": "Aling Nena Sari-Sari",
  "ownerName": "Nena Cruz",
  "contactNumber": "09171234567",
  "address": "123 Rizal St, Quezon City",
  "businessType": "grocery",
  "deploymentMode": "standalone_tablet",
  "licenseKey": "PCPOS-7KQ2-M9XD-4TWA-H3NE",
  "vatRegistered": true,
  "tin": "123-456-789-000",
  "branchName": "Main Branch",
  "receiptHeader": "Salamat po!",
  "timezone": "Asia/Manila"
}
```

`businessType`: `grocery`, `cafe`, `restaurant`, `retail`, `fast_food`, `salon`, `hotel`, `pharmacy`, `other`. It sets the default industry modules. Omit `licenseKey` to start the trial plan. Response `201`: `{ tenantId, userId, branchId, accessToken, refreshToken, expiresIn }`.

Provider staff log in without a tenant and must enable 2FA. Until they do, login returns `mustEnroll2fa: true` and provider routes return 403.

## Business, branches, staff

| Method | Path | Permission | Notes |
|---|---|---|---|
| GET | `/businesses/me` | any | |
| PATCH | `/businesses/me` | business.manage | Name, address, TIN, receipt text, VAT settings, `deployment_mode`, `enabled_modules`, `onboarding_step`. |
| GET | `/branches` | any | Only branches the user is assigned to (all for owners). |
| POST | `/branches` | branches.manage | `{ code, name, address?, contactNumber? }`. Plan branch limit applies. |
| PATCH | `/branches/:id` | branches.manage | |
| DELETE | `/branches/:id` | branches.manage | Archives. Branches with history are never deleted. |
| GET | `/roles` | employees.manage | Roles with permission lists. |
| POST | `/roles` | roles.manage | `{ name, permissions[] }` |
| PUT | `/roles/:id/permissions` | roles.manage | Replace the list. The owner role cannot be changed. |
| GET | `/users` | employees.manage | Managers see only staff in their branches. |
| POST | `/users` | employees.manage | `{ email, fullName, password, roleId, branchIds[], pin? }`. PIN is 4 to 6 digits, used for approvals and offline sign-in. Plan user limit applies. |
| PATCH | `/users/:id` | employees.manage | `{ status?, fullName? }`. Disabling ends all the user's sessions. |

## Licenses and devices

| Method | Path | Permission | Notes |
|---|---|---|---|
| GET | `/licenses/current` | any | Plan, limits, features, expiry, and current usage. |
| GET | `/subscriptions/current` | subscriptions.manage | |
| POST | `/devices` | devices.manage | Register a terminal. Returns `deviceId`, `terminalCode`, `licenseToken`. Same fingerprint returns the existing device. |
| GET | `/devices` | devices.manage or readings.x | Staff with only `readings.x` see their branches' terminals. |
| POST | `/devices/:id/heartbeat` | any | Returns a fresh `licenseToken` and `serverTime`. Call whenever online. |
| POST | `/devices/:id/revoke` | devices.manage | Also ends sessions bound to the device. |

Device registration body: `{ branchId, name, platform, hardwareFingerprint, terminalCode?, appVersion? }`. `platform`: `android`, `ios`, `windows`, `macos`, `linux`, `web`.

## Catalog

| Method | Path | Permission | Notes |
|---|---|---|---|
| GET | `/categories` | products.view | |
| POST | `/categories` | products.manage | |
| GET | `/products` | products.view | `q` (name, exact SKU or barcode), `categoryId`, `includeArchived=1`, `limit` ≤ 500, `offset`. |
| GET | `/products/:id` | products.view | Includes variants, modifiers, recipe. |
| POST | `/products` | products.manage | See below. Optional client `id`. |
| PATCH | `/products/:id` | products.manage | Must include `version`. Stale version: 409 with `details.current`. |
| DELETE | `/products/:id` | products.manage | Archives. `?hard=1` deletes only if the product has no sales, ledger or purchase history. |
| PUT | `/products/:id/options` | products.manage | Full list of sizes and add-on groups. See below. |
| POST | `/products/import` | products.manage | Bulk create/update from spreadsheet rows. See below. |
| POST | `/products/:id/images` | products.manage | Raw JPEG/PNG/WebP body, up to 2 MB, 5 per product. Optional `?id=` from the device. |
| GET | `/products/:id/images` | products.view | Photo list. |
| GET | `/products/:id/images/:imageId` | products.view | Photo bytes. Cacheable; ids never change content. |
| DELETE | `/products/:id/images/:imageId` | products.manage | |
| GET | `/customers` | customers.manage | `q` searches name and phone. |
| POST | `/customers` | customers.manage | `sc_pwd_type` (`SC`/`PWD`) needs `sc_pwd_id`. |
| GET | `/customers/:id/history` | customers.manage | Last 100 sales. |
| GET | `/suppliers` | suppliers.manage | |
| POST | `/suppliers` | suppliers.manage | |

Product body fields: `name`, `selling_price`, `cost_price`, `discount_price`, `category_id`, `sku`, `barcode`, `unit`, `track_stock`, `min_stock`, `vat_exempt`, `is_ingredient`, `channel_prices` (e.g. `{"grabfood": 13900}`), `variants[]` (`name`, `sku`, `barcode`, `price_delta`), `modifiers[]` (`group_name`, `name`, `price_delta`, `ingredient_id`, `ingredient_qty`, `min_select`, `max_select`), `recipe[]` (`ingredient_id`, `quantity`).

`PUT /products/:id/options`:

```json
{
  "variants": [{ "id": "optional", "name": "Large", "price_delta": 2000 }],
  "modifiers": [
    { "group_name": "Sugar", "name": "50%", "min_select": 1, "max_select": 1 },
    { "group_name": "Add-ons", "name": "Extra pearls", "price_delta": 1500, "ingredient_id": "…", "ingredient_qty": 30, "max_select": 3 }
  ]
}
```

Rows with a known `id` are updated; rows left out are archived, not deleted, because past sales and delivery mappings refer to them. Every option in a group shares the group's `min_select`/`max_select`. An option with `ingredient_id` deducts `ingredient_qty` of that ingredient per item sold.

`POST /products/import`: `{ branchId?, rows: [{ name, selling_price, sku?, barcode?, category?, cost_price?, unit?, min_stock?, track_stock?, vat_exempt?, opening_stock? }] }`, up to 1000 rows. Matches existing products by SKU, then barcode, and updates them; others are created. Unknown categories are created. `opening_stock` needs `branchId` and becomes a `stock_in` movement. Response: `{ importId, created, updated, stocked, errors: [{ row, message }] }`. Bad rows are skipped and listed; good rows still import.

## Inventory and purchasing

| Method | Path | Permission | Notes |
|---|---|---|---|
| GET | `/inventory?branchId=` | inventory.view | On hand, valuation, availability per product. |
| GET | `/inventory/ledger?branchId=&productId=` | inventory.view | Last 500 movements. |
| POST | `/inventory/movements` | inventory.adjust | `{ branchId, type, reason, items: [{ productId, quantity }] }`. `type`: `stock_in`, `stock_out`, `adjustment`, `damaged`, `expired`. Sign must match the type. |
| POST | `/inventory/counts` | inventory.adjust | `{ branchId, items: [{ productId, counted }] }`. Records the difference. |
| POST | `/inventory/transfers` | inventory.transfer | Stock leaves the source branch now. |
| GET | `/inventory/transfers?branchId=` | inventory.view | Transfers in transit to or from the branch. |
| POST | `/inventory/transfers/:id/receive` | inventory.transfer | Stock arrives at the destination. |
| POST | `/inventory/availability` | inventory.adjust | `{ branchId, productId, unavailable, hiddenChannels[] }` |
| POST | `/purchases` | purchases.manage | `{ branchId, supplierId, items: [{ productId, quantity, unitCost }], submit? }` |
| GET | `/purchases` | purchases.manage | |
| GET | `/purchases/:id/items` | purchases.manage | Ordered and received quantities per line. |
| POST | `/purchases/:id/receive` | purchases.manage | `{ items: [{ itemId, quantity }], supplierInvoiceRef? }`. Partial receiving allowed. Updates product cost. |

## POS and sales

| Method | Path | Permission | Notes |
|---|---|---|---|
| POST | `/pos/doc-number` | pos.sell | `{ deviceId, docType }` → next number. For web terminals without local storage. |
| POST | `/sales` | pos.sell | Record a completed sale. Idempotent. |
| GET | `/sales` | sales.view.* | Scope follows permission: all, branch, or own. `branchId`, `from`, `to` (UTC), `limit`, `offset`. |
| GET | `/sales/:id` | sales.view.* | Items, payments, discounts, refunds, void. |
| POST | `/sales/:id/refunds` | refunds.request | Needs `refunds.approve` or an approver PIN. |
| POST | `/sales/:id/void` | pos.sell | Needs `voids.approve` or an approver PIN. Only sales with no refunds. |
| POST | `/receipts/:saleId/reprint` | receipts.reprint | Logs the reprint; returns `reprintNumber` to print on the copy. |
| POST | `/pos/held-orders` | pos.hold | Create or update. Survives restarts. |
| GET | `/pos/held-orders?branchId=` | pos.hold | |
| POST | `/pos/held-orders/:id/resume` or `/cancel` | pos.hold | |

`POST /sales`:

```json
{
  "id": "1f0c…",                       
  "idempotencyKey": "sale:1f0c…",
  "branchId": "…",
  "deviceId": "…",
  "shiftId": "…",
  "customerId": null,
  "docNumber": "SI-T01-00000042",
  "channel": "dine_in",
  "localCreatedAt": "2026-11-11T05:30:00.000Z",
  "lines": [
    { "lineId": "1", "productId": "…", "unitPrice": 11200, "quantity": 2,
      "modifiers": [{ "modifierId": "…", "name": "Extra shot", "priceDelta": 2500 }],
      "discount": { "kind": "percent", "bps": 1000, "reason": "staff" } }
  ],
  "orderDiscount": { "kind": "fixed", "amount": 2000, "reason": "promo" },
  "scPwd": [{ "type": "SC", "idNumber": "SC-0001", "name": "Lola Nena", "lineIds": ["1"], "share": 0.5 }],
  "clientTotal": 28700,
  "payments": [
    { "method": "gcash", "amount": 10000, "reference": "GC123456789" },
    { "method": "cash", "amount": 20000 }
  ],
  "notes": "no ice"
}
```

- `channel`: `dine_in`, `takeout`, `delivery`, `pickup`, `grabfood`, `foodpanda`, `precodes_online`, `other`.
- `docNumber` must be `SI-<terminalCode>-<8 digits>` for the sending device.
- The server checks the license against `localCreatedAt`, so offline sales made before a suspension or expiry are accepted later.
- Response `201`: `{ saleId, docNumber, total, change, duplicate: false }`. Sending the same `idempotencyKey` again returns `200` with the original sale and `duplicate: true`.

Refund body: `{ idempotencyKey, reason, method, returnToStock?, items: [{ saleItemId, quantity }], approverId?, approverPin?, shiftId?, docNumber? }`. The amount is the item's net (after discounts) in proportion to the quantity returned; the last unit gets whatever remains so totals reconcile to the centavo.

## Shifts and expenses

| Method | Path | Permission | Notes |
|---|---|---|---|
| POST | `/shifts` | shifts.operate | `{ id?, branchId, deviceId, openingCash, openedAt? }` |
| POST | `/shifts/:id/cash` | shifts.operate | `{ type: cash_in \| cash_out \| payout, amount, reason }` |
| POST | `/shifts/:id/close` | shifts.operate | `{ actualCash, note? }` → expected, actual, discrepancy. |
| POST | `/shifts/:id/approve` | shifts.approve | Manager signs off a closed shift. |
| GET | `/shifts` | shifts.operate | Approvers see their branches; cashiers see their own. |
| GET | `/shifts/:id` | shifts.operate | Movements and computed summary. |
| POST | `/expenses` | expenses.manage | `{ branchId, category, amount, expenseDate, paymentMethod, description?, attachmentKey? }` |
| GET | `/expenses` | expenses.manage | |
| PATCH | `/expenses/:id` | expenses.manage | Edit, or `{ "void": true }`. Every change is audited with before/after. |

Expected cash = opening + cash in + cash sales − cash out − payouts − cash refunds. Cash sales count what stayed in the drawer (tendered minus change).

## Reports and readings

All report routes accept `from`, `to` (required), `branchId`, `cashierId`, `channel`, and `format=csv`.

| Method | Path | Permission | Returns |
|---|---|---|---|
| GET | `/reports/sales-summary?groupBy=` | reports.branch | `groupBy`: day, week, month, year, branch, cashier, channel |
| GET | `/reports/sales-by-product` | reports.branch | Quantity, net sales, cost per product with category |
| GET | `/reports/sales-by-payment` | reports.branch | Totals per payment method |
| GET | `/reports/financial` | reports.financial | Gross, discounts, SC/PWD, VAT, refunds, net, COGS, gross profit, expenses, estimated profit |
| GET | `/reports/cashiers` | reports.branch | Sales, discounts, refunds, cash discrepancy per cashier |
| GET | `/reports/inventory-movements` | inventory.view | Movement totals by product and type |
| GET | `/reports/delivery` | reports.financial | Production orders only: gross, platform vs merchant discounts, commissions, estimated vs actual settlement |
| POST | `/readings/x` | readings.x | `{ deviceId, businessDate }`. Snapshot; changes nothing. |
| POST | `/readings/z` | readings.z | Once per device per date. All shifts on the device must be closed. |
| GET | `/readings` | readings.x | History |
| GET | `/journal/:deviceId/verify` | audit.view | Checks the hash chain. |
| GET | `/audit-logs` | audit.view | |

## Sync

| Method | Path | Notes |
|---|---|---|
| POST | `/sync/push` | `{ deviceId, operations: [{ idempotencyKey, entity, entityId, baseVersion?, payload, createdAt }] }`, up to 100. |
| GET | `/sync/pull?since=&branchId=` | Changes since the cursor; `since=0` for a full snapshot. |
| GET | `/sync/logs?deviceId=` | Rejected and conflicting operations (devices.manage). |

`entity`: `category`, `sale`, `refund`, `void`, `shift`, `cash_movement`, `inventory_movement`, `expense`, `customer`, `product`, `product_options`. For `shift`, put `"action": "open"` or `"close"` in the payload. Details in [offline-sync.md](offline-sync.md).

## Delivery integrations

| Method | Path | Permission | Notes |
|---|---|---|---|
| POST | `/integrations/webhooks/:platform/:environment` | signature | Platform → Precodes. |
| GET | `/integrations` | integrations.manage | Status, last order, pending and failed operations, mapped stores. |
| POST | `/integrations` | integrations.manage | Connect or reauthorize. `{ platform, environment, credentials, deductionStage?, autoAccept? }`. Production refused until the connector is activated. |
| PATCH | `/integrations/:id` | integrations.manage | Disconnect (revokes credentials), change deduction stage, auto-accept. |
| POST | `/integrations/:id/stores` | integrations.manage | `{ externalStoreId, branchId }` |
| PUT | `/integrations/:id/products` | integrations.manage | `{ mappings: [{ externalProductId, name, productId?, variantId?, price? }] }` |
| GET | `/integrations/:id/unmapped` | integrations.manage | Products missing on either side. |
| GET | `/integrations/orders` | integrations.orders | Unified inbox. `isTest` is true for mock and sandbox orders. |
| POST | `/integrations/orders/:id/status` | integrations.orders | `{ status, reason? }`. Reject needs a reason. |
| GET | `/integrations/:id/logs` | integrations.manage | Logs and outbound jobs. |
| POST | `/integrations/jobs/:id/retry` | integrations.manage | |
| POST | `/integrations/:id/test-order` | integrations.manage | Mock mode only. Sends a signed order through the real webhook path. |

## Provider (Precodes staff, 2FA required)

| Method | Path | Permission |
|---|---|---|
| GET | `/provider/overview` | provider.monitoring.view |
| GET | `/provider/businesses?q=` | provider.businesses.view |
| POST | `/provider/businesses/:tenantId/status` | provider.businesses.manage (`{ status, reason }`) |
| GET, POST | `/provider/plans` | provider.plans.manage |
| GET, POST | `/provider/licenses` | provider.licenses.manage (`POST { planId, count?, expiresAt? }`) |
| POST | `/provider/licenses/:id/actions` | provider.licenses.manage |
| GET | `/provider/devices` | provider.devices.manage |
| POST | `/provider/devices/:id/status` | provider.devices.manage |
| GET | `/provider/monitoring/integrations` | provider.monitoring.view |
| GET | `/provider/monitoring/sync` | provider.monitoring.view |
| GET | `/provider/audit` | provider.audit.view |
| POST | `/provider/staff` | provider.staff.manage |
| POST | `/provider/versions` | provider.versions.manage |
| GET | `/provider/support/tickets` | provider.support.manage |
| GET | `/provider/support/tickets/:id` | provider.support.manage (diagnostics only while the owner's grant is active) |
| POST | `/provider/support/tickets/:id/status` | provider.support.manage |

License actions: `suspend`, `reactivate`, `extend` (`days`), `change_plan` (`planId`), `set_limits` (`maxBranches`, `maxTerminals`, `maxUsers`), `revoke`.

## System

| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/health` | none | |
| GET | `/app/versions/latest?platform=` | none | Update check and download center. |
| GET | `/app/versions/history?platform=` | none | |
| POST | `/backups?deviceId=` | backups.manage | Raw SQLite file as body, `x-sha256` header. Rejected if the checksum does not match. |
| GET | `/backups` | backups.manage | |
| GET | `/backups/:id/download` | backups.manage | Response carries `x-sha256` for the device to verify before restoring. |
| POST | `/support/tickets` | any | `diagnostics` is redacted before storage. |
| GET | `/support/tickets` | any | |
| POST | `/support/tickets/:id/grant-access` | business.manage | `{ hours }` (1 to 72) |
| GET | `/notifications?branchId=` | any | New delivery orders and alerts. |

## Industry modules (migration 0004)

| Method | Path | Permission | Notes |
|---|---|---|---|
| POST | /tables | tables.manage | Upsert by id |
| DELETE | /tables/:id | tables.manage | Refused while the table has an open order |
| GET | /tables/board | tables.serve | Tables with their open order |
| POST | /tables/:id/transfer | tables.serve | Move the open order to another table |
| POST | /kitchen/tickets | tables.serve | Idempotent by id; assigns the daily number |
| GET | /kitchen/tickets | kitchen.view | Open tickets for a branch |
| POST | /kitchen/tickets/:id/status | kitchen.view | Forward-only status change |
| POST, GET, PATCH | /appointments | appointments.manage | Overlap check per staff member |
| GET | /reports/commissions | reports.view | Commission per staff member |
| POST, GET | /inventory/batches | inventory.adjust | Batches with lot and expiry |
| POST | /inventory/batches/:id/dispose | inventory.adjust | Writes off what is left |
| POST, PATCH | /rooms | rooms.manage | Also creates the night product |
| GET | /rooms/board | stays.manage | Rooms with current stay |
| POST | /stays | stays.manage | Check in |
| POST, DELETE | /stays/:id/charges | stays.manage | Folio charges |
| GET | /stays/:id/folio | stays.manage | Lines in sale format |
| POST | /stays/:id/checkout | stays.manage | Needs the saleId of the paid folio |

POST /sales also accepts `staffId` per line and `rxReference`. It returns 400 when a product needs a prescription and no reference is sent.

## Sign-up and licensing (migration 0006)

| Method | Path | Permission | Notes |
|---|---|---|---|
| POST | /auth/register | public | Also accepts `website` (must start with http:// or https://) |
| GET | /onboarding | any business user | Trial flag, days left, `locked`, and counts for the setup checklist |
| POST | /licenses/activate | subscriptions.manage | Body `{ licenseKey }`. 404 if unknown, 409 if already used |


## Accounts, platform settings and billing (migration 0007)

| Method | Path | Permission | Notes |
|---|---|---|---|
| GET | /auth/options | public | `{ google }`, cached 5 minutes |
| GET | /auth/google/url | public | Google consent URL with a signed state that expires in 10 minutes |
| POST | /auth/google | public, rate-limited | Body `{ code, state }`. Returns tokens for known users, or `{ signupToken, email, name }` for new emails |
| POST | /auth/register | public | Also accepts `googleToken` in place of email and password |
| POST | /auth/password/forgot | public, 5 a minute per IP | Always `{ ok: true }` |
| POST | /auth/password/reset | public, 5 a minute per IP | Body `{ token, password }`. Ends every session of the user |
| GET | /billing/plans | business user | Paid plans and `onlinePayment` |
| POST | /billing/checkout | subscriptions.manage | Body `{ planId }`. Returns HitPay `url` |
| GET | /billing/payments, /billing/payments/:id | subscriptions.manage | This business's online payments |
| POST | /billing/webhooks/hitpay | HitPay signature | Raw JSON, `Hitpay-Signature` header |
| GET | /provider/settings | provider.settings.manage | Settings with secrets masked, connection status, values to copy into Google and HitPay |
| PUT | /provider/settings | provider.settings.manage | Body `{ "<key>": "<value>" }`; empty string or null removes a key |
| POST | /provider/settings/test-email | provider.settings.manage | Sends a test email to the signed-in admin |
| GET | /provider/emails | provider.settings.manage | Last 100 emails with status |
| GET | /provider/payments | provider.licenses.manage | Last 200 online payments |


## Kinds of business (migration 0008)

POST /auth/register accepts `industry` (an ID from `packages/core/src/industries.ts`) instead of `businessType`. The API stores the base type in `business_type`, the choice in `industry`, and for `custom` the owner's words from `industryLabel` (2 to 60 characters). An unknown industry returns 400. Older clients that send `businessType` still work. PATCH /businesses/me accepts `industry_label`. Provider lists and the overview's businesses-by-type use the industry.


## Business Builder (migration 0009)

| Method | Path | Permission | Notes |
|---|---|---|---|
| GET | /provider/businesses/:tenantId/config | provider.builder.manage | Business, modules, saved tablet layout, resolved tabs, brand |
| PUT | /provider/businesses/:tenantId/config | provider.builder.manage | Any of `modules`, `tabletLayout`, `brand`. Unknown module or tab IDs return 400; a logo that is not a small PNG, JPEG or WebP data URL returns 400 |
| GET, POST | /provider/templates | provider.builder.manage | Body `{ name, description?, industry?, modules, tabletLayout }`. Duplicate name returns 409 |
| DELETE | /provider/templates/:id | provider.builder.manage | |

Industry endpoints (tables, kitchen, appointments, commissions, batches, rooms, stays) return 403 when the business does not have the matching module.


## Staff access board

| Method | Path | Permission | Notes |
|---|---|---|---|
| GET | /users/:id/access | employees.manage | Role, role permissions, per-person changes, effective list |
| PUT | /users/:id/access | employees.manage | Body `{ permissions: [...] }`, the full list the person should have. 403 for owner-only permissions, for the owner's own account, and for anything a manager does not have; 400 for unknown codes |

Sync pull returns staff with their effective permissions (role plus per-person changes) and `exact: true`.


## People and payroll (migrations 0010 and 0011)

Guide: [guides/staff-and-payroll.md](guides/staff-and-payroll.md). Amounts are centavos, dates are Manila dates.

Every signed-in staff member (no extra permission):

| Method | Path | Notes |
|---|---|---|
| GET | /me/work?from&to | Own profile, today, next 7 days of shifts, DTR days and totals, leave balances and requests, cash advances, released payslips |
| POST | /me/clock | `{ action: "in" \| "out", branchId? }` |
| POST | /me/leave | `{ leaveTypeId, startDate, endDate, halfDay?, reason? }`. 409 when over the balance or overlapping |
| POST | /me/leave/:id/cancel | Pending requests only |
| POST | /me/cash-advance | `{ amount, reason? }`, waits for approval |
| GET | /me/payslips/:id | Own released payslip; payroll staff can open any |
| POST | /me/password | `{ currentPassword, newPassword }`. Signs out other sessions and clears `mustChangePassword` |

Managers (`people.manage`, own branches) and payroll staff (`payroll.manage`):

| Method | Path | Permission | Notes |
|---|---|---|---|
| GET | /people | people.manage | Staff with profiles. Rates only with payroll.manage |
| PUT | /people/:userId/profile | people.manage | Position, branch, employment type, government numbers. `rateType` (`hourly`, `daily`, `monthly`), `rate`, `hoursPerDay` (quarter hours, up to 16), `daysPerYear`, `paySchedule`, `allowance` need payroll.manage |
| GET | /people/staff/:userId | people.manage | One person's DTR and leave |
| GET, PUT | /people/schedule | people.manage | Shifts by date with branch and assignment |
| GET | /people/attendance | people.manage | Totals per person for a period |
| PUT | /people/:userId/attendance/:date | people.manage | Fix times, approve overtime minutes, add a note |
| GET | /people/leave | people.manage | Requests |
| POST | /people/leave/:id/decide | people.manage | `{ approve, note? }`. Nobody approves their own |
| GET, POST | /people/leave-types | people.manage | Leave kinds and days per year |
| GET, POST, DELETE | /people/holidays | people.manage | Regular and special days |
| GET, POST | /payroll/cash-advances | payroll.manage | List, give, approve or decline |
| GET, POST | /payroll/runs | payroll.manage | `POST { periodStart, periodEnd, payDate?, paySchedule? }` computes a draft from the DTR |
| GET, DELETE | /payroll/runs/:id | payroll.manage | Draft with payslips; delete a draft |
| POST | /payroll/runs/:id/release | payroll.manage | Staff can now see payslips; cash advance balances go down |
| GET | /payroll/thirteenth-month?year | payroll.manage | Basic pay so far and 13th month per person |
| GET | /payroll/remittances?month | payroll.manage | SSS, PhilHealth, Pag-IBIG and withholding tax, employee and employer shares |

Shared devices:

| Method | Path | Notes |
|---|---|---|
| POST | /attendance/punch | From a registered device: `{ userId, action, at, branchId?, id? }`. Replays are answered `duplicate: true`. Sync entity `attendance_punch` |
| POST | /kiosk/me | Device token only. `{ method, path, userId, pin, body? }` runs one of the `/me` routes above (not `/me/clock` or `/me/password`) as that staff member after checking the PIN. 30 calls a minute per IP |

Staff accounts:

| Method | Path | Permission | Notes |
|---|---|---|---|
| POST | /users | employees.manage | `password` is optional. Without it the API makes a temporary one, returns it once as `tempPassword`, sets `must_change_password`, and emails the person (`sendEmail`, default true, needs Brevo) |
| POST | /users/:id/password | employees.manage | Reset: new temporary password, all sessions ended, email sent. 403 for the owner and for a manager resetting a manager; 400 for yourself |
| GET | /auth/me | signed in | Now includes `mustChangePassword` |

## Business login link and look (migration 0012)

Guide: [guides/business-login-link.md](guides/business-login-link.md).

| Method | Path | Permission | Notes |
|---|---|---|---|
| GET | /public/business/:slug | none | `{ slug, moved, name, brand }` for the login page. Old names answer with the current `slug` and `moved: true`. 120 calls a minute per IP |
| GET | /business/link | signed in | `{ slug, loginUrl, name, brand, brandLocked }` |
| PUT | /business/link | owner | `{ slug }`. 400 for a bad or reserved name, 409 when taken |
| PUT | /business/brand | owner | `{ brand: { displayName?, primary?, accent?, logo? } }`. 400 for a main color too light for white text, 403 when Precodes locked the look |
| POST | /auth/login | none | Accepts `business` (the link name). Staff without it get 403 `use_business_link` with `details.loginUrl` and `details.loginPath`. A link of another business answers 401 like a wrong password. Logins with `deviceId` skip this check |
| POST | /auth/register | none | Accepts `slug`; otherwise one is made from the business name. Returns `slug` |
| PUT | /provider/businesses/:tenantId/config | provider.builder.manage | Also accepts `brandLocked` |

## Owner insights and taxes (migration 0013)

Guide: [guides/owner-insights-and-tax.md](guides/owner-insights-and-tax.md).

| Method | Path | Permission | Notes |
|---|---|---|---|
| GET | /insights?from&to&branchId | reports.financial | 1 to 400 days. `kpis` and `previousKpis` (net sales, transactions, average sale, gross profit, expenses, payroll, profit, margin), `series` per day, `heat` (7 days by 24 hours), `products`, `payments`, `expenseCategories`, `today`, `updatedAt`. One D1 batch |
| GET | /tax/overview?year | reports.financial, all branches | Per quarter: sales, output and input VAT, VAT payable or percentage tax, form and due date, costs, taxable income. Year to date income tax estimate, tax withheld by month, VAT threshold, deadlines for the next 120 days |
| PUT | /tax/settings | owner | `{ regime: "graduated" \| "eight_percent" \| "corporate" }` |
| POST | /expenses | expenses.manage | Also accepts `inputVat` (not above the amount), `supplierName`, `supplierTin` |


## Website demo form (migration 0014)

| Method | Path | Permission | Notes |
|---|---|---|---|
| POST | /public/demo-requests | none | `{ name, businessName, businessType, contact }`. 120 calls a minute per IP |
| GET | /provider/demo-requests | provider.businesses.view | Latest 200 |

# Testing

```bash
npm test                       # both suites
npm run test -w @precodes/core # business rules only
npm run test -w @precodes/api  # end-to-end API
```

The API suite runs the real Worker (`src/index.ts`) against an in-memory SQLite database loaded with the real migrations. `test/setup.ts` wraps `node:sqlite` with the D1 interface, and its `batch()` commits or rolls back as a unit like D1 does. No mocks of the API's own code.

## Core suites: `packages/core/test` (37 tests)

`core.test.ts` (18), `payroll.test.ts` (10: SSS, PhilHealth, Pag-IBIG, withholding tax, DTR late and overtime, payslips for daily, monthly and hourly staff, 13th month), `tax.test.ts` (6: percentage tax, graduated, 8% and corporate income tax, BIR deadlines, quarter ranges, price calculator) and `slug.test.ts` (3: link names, reserved names, color contrast).

### `core.test.ts`

Money allocation and formatting; VAT split; SC full and shared portions; promo not stacking on SC; non-VAT business; weighed quantities; split payments and change; GCash reference and card rules; shift expected cash; ledger sign rules; recipe deduction; license signing, tampering and every evaluation mode; sync decisions and retry limit; external order status ordering and stock timing; document number format; shared fixtures in `packages/core/fixtures/cart-cases.json` still match the engine.

## API suites: `apps/api/test` (66 tests)

| File | Tests | Covers |
|---|---|---|
| `api.test.ts` | 30 | The PRD table below, plus owner insights matching the financial report and the tax overview |
| `people.test.ts` | 12 | People and payroll permissions, profiles and pay privacy, schedules, clock in and out, DTR fixes, leave, offline punches, payroll run and release, holidays, PIN access on a shared tablet, hourly pay, temporary passwords and resets, business login link rules and the owner's look |
| `platform.test.ts` | 8 | Provider settings, Brevo emails, Google sign-in, password reset, HitPay payments |
| `industry.test.ts` | 7 | Tables, kitchen, appointments, batches, rooms |
| `builder.test.ts` | 4 | Business Builder and feature gating |
| `signup.test.ts` | 3 | Sign-up wizard, trial, license activation |
| `access.test.ts` | 2 | Staff access board |

Staff sign in through their business link in these tests (`slugOf` in `setup.ts`), because the main login refuses them.

### `api.test.ts`

Mapped to PRD section 33:

| PRD 33 | Covered by |
|---|---|
| 33.1 registration, login, license activation, onboarding | onboarding; duplicate email; provider license generation and single activation |
| 33.1 branch and employee management | staff roles test (plan user limit, cashier blocked from branches and financial reports) |
| 33.1 product management | products/recipes; optimistic versioning; photos (type checked by content bytes, a disguised script refused, served only to the owner, listed in sync); sizes and add-ons (archived on removal, add-on ingredient deducted, sent in delta pull); CSV import (create, update by SKU, categories, opening stock, bad rows reported) |
| 33.1 checkout, payments, discounts | SC sale with GCash + cash change; total mismatch; card rule |
| 33.1 refunds | manager PIN approval, wrong PIN, over-refund refused |
| 33.1 shifts | expected cash and discrepancy, approval |
| 33.1 inventory | purchase order partial and full receiving (stock and cost); branch-to-branch transfer received once; stock in, wrong-sign movement, deduction once per sale, recipe deduction, refund return |
| 33.1 reports | financial report separates gross, discounts, refunds, net; CSV export; X/Z readings |
| 33.3 offline | standalone tablet upgrade (local category, product, shift, sale and refund in one push); sync push applied → duplicate; stock unchanged on retry; missing dependency retryable and stops the batch; pull snapshot then delta |
| 33.4 integrations | mock order through webhook path; invalid signature; duplicate webhook; out-of-order merchant status; mock orders do not move stock; credentials encrypted at rest; production mode refused |
| 33.5 security | cross-tenant read, edit and sync; device revocation ends sessions; refresh token reuse; login lockout; provider 2FA; provider cannot read sales |
| 20 / 21 BIR records | Z once per day with grand total; journal tamper detection |

## Not covered yet

- 33.2 Android device tests: `apps/pos/test` has unit and SQLite tests; on-device installation and hardware tests need a real tablet. See [pos-app.md](pos-app.md).
- 33.6 performance: needs a load script against a deployed staging Worker (planned with k6: 20 terminals pushing 100-op batches, 50k-product catalog pull).
- Backup upload and download: the R2 path is not exercised in tests (no R2 in the test setup). Add a small in-memory bucket to `setup.ts`.

## Web dashboards

`apps/web/test/csv.test.ts` checks the CSV reader against an Excel-style export (BOM, quoted commas, peso signs, Filipino headers). No browser tests yet. Two scripted checks ran on `apps/web`: every `.ts`/`.tsx` file parses with esbuild, and every API path the pages call matches a route in `apps/api/src/routes`. Playwright tests against a running API are the next step.

# Tax and discounts

All math is in `packages/core/src/cart.ts`. Every platform uses it, and the API recomputes each sale with it.

> These rules follow the common reading of RA 9994 (Senior Citizens Act) and RA 10754 (PWD Act) for VAT-registered businesses. Precodes is not BIR-accredited. A Philippine tax professional must confirm the settings for each business before it goes live. Every rate below is a business setting, not a constant.

## Settings

Stored on `businesses` and passed to `computeCart` as `TaxConfig`.

| Setting | Default | Meaning |
|---|---|---|
| `vat_registered` | 1 | 0 for non-VAT businesses. No VAT lines are produced. |
| `vat_rate_bps` | 1200 | 12% VAT. Selling prices include VAT. |
| `sc_pwd_discount_bps` | 2000 | 20% statutory discount. |
| `sc_pwd_vat_exempt` | 1 | VAT is removed from the SC/PWD portion before the 20% discount. |

Per product: `vat_exempt = 1` for goods the law exempts from VAT.

## Order of operations for one line

1. Gross = (unit price + modifier prices) × quantity, rounded to the centavo.
2. Line discount (percent or fixed), capped at gross.
3. SC/PWD share. A holder covers all of a line (`share` 1) or part of it (1 senior in a party of 4 sharing a platter: `share` 0.25).
4. On the SC/PWD portion: remove VAT (`portion × 100/112`), then take 20% off what remains.
5. Order-level discount is spread across the regular portions only, in proportion to their size. A senior does not get a promo discount on top of the statutory one for the same amount.
6. VAT split on the regular portion: vatable = net × 100/112, VAT = net − vatable. The SC/PWD portion is reported as VAT-exempt sales.

Rounding: half away from zero at each step that produces money. Splits use largest-remainder allocation so parts always add back to the whole.

## Worked examples

**Regular sale.** Iced coffee ₱112.00. Vatable ₱100.00, VAT ₱12.00, total ₱112.00.

**Senior buys one coffee.** ₱112.00 → remove VAT → ₱100.00 → 20% off → ₱80.00. Receipt shows SC discount ₱20.00, VAT exemption ₱12.00, VAT-exempt sales ₱80.00, VAT ₱0.00.

**Group platter, one senior of four.** Platter ₱448.00. Senior's share ₱112.00 becomes ₱80.00. The other ₱336.00 stays regular (vatable ₱300.00, VAT ₱36.00). Total ₱416.00.

**Senior coffee plus a cake, 10% promo on the order.** Coffee is the senior's: ₱80.00. Cake ₱112.00 gets the promo: ₱100.80. Total ₱180.80. The promo did not touch the coffee.

All four are test cases in `packages/core/test/core.test.ts`.

## What the sale records

Each sale stores `gross_sales`, `line_discounts`, `sc_pwd_discount`, `sc_pwd_vat_removed`, `order_discount`, `vatable_sales`, `vat_amount`, `vat_exempt_sales`, `total`. Each SC/PWD claim also writes a `sale_discounts` row with the ID number and holder name, which the BIR asks to see.

## Payments

`packages/core/src/payments.ts`:

- Split payments are allowed. Non-cash payments may not exceed the balance left.
- Only cash produces change.
- GCash, Maya and bank transfer need a reference number. It is stored with `verification = 'manual'`. Nothing is checked with the provider.
- Cards: only the last 4 digits may be stored. A longer number is rejected.

## BIR-ready records

| BIR concept | Where |
|---|---|
| Sequential invoice numbers per terminal | `sales.doc_number` (`SI-T01-00000001`), `receipt_sequences` |
| Electronic journal | `electronic_journal_entries`, hash-chained; `GET /api/v1/journal/:deviceId/verify` |
| X-reading | `POST /api/v1/readings/x` |
| Z-reading, once per day, with Z counter | `POST /api/v1/readings/z`, unique index `idx_z_once` |
| Grand total | `daily_readings.grand_total_before/after`, carried from the previous Z |
| Reprint history | `receipt_reprints` |
| Cancellations and adjustments | `sale_voids`, `sale_refunds`; sales are never deleted |
| Audit trail | `audit_logs` |

Before any accreditation application, confirm with a tax professional: receipt wording (Sales Invoice vs Official Receipt under the Ease of Paying Taxes Act), required header fields, retention period, and whether the Z counter and grand total format match the current revenue regulations.

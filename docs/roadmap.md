# Roadmap and PRD coverage

Status as of this commit. "API" means the server side exists and is tested unless the notes say otherwise. Anything that needs a screen is waiting for the apps.

## PRD sections

| § | Topic | API and data | Apps |
|---|---|---|---|
| 2 | Platforms and deployment modes | Mode stored per business; same data model for all modes | Flutter app for Android/iOS/desktop written; not yet compiled |
| 3 | Stack and architecture | Workers, D1, R2, cron. Queues not used yet; cron covers retries. | n/a |
| 4 | Roles and permissions | Done: system roles, custom roles, backend enforcement, branch scoping | n/a |
| 5 | Onboarding | Register creates everything through step 7; later steps are settings | Tablet setup screen and web sign-up done |
| 6 | Tenants and branches | Done | n/a |
| 7 | Licensing | Done: keys, plans, limits, signed offline tokens, provider controls | Device-side check uses `core/license.ts` |
| 8 | Standalone Android tablet | Data model and sync contract ready | Done in `apps/pos`: no hardware required, digital receipts, local data, backup, upgrade to cloud |
| 9 | Core POS | Sales, channels, split payments, discounts, SC/PWD, held orders, sizes and add-ons | Tablet and web POS: all of these |
| 10 | Shifts and cash | Done | n/a |
| 11 | Returns, refunds, voids | Done, with manager PIN approval | n/a |
| 12 | Products and inventory | Products, photos, variants, modifiers, recipes, ledger, adjustments, counts, transfers, suppliers, POs, receiving, CSV import | Tablet and dashboard: photos, options, scan-to-receive, CSV import |
| 13 | Offline and sync | Server protocol done | Device push/pull/heartbeat, restart recovery, retry limit |
| 14 | GrabFood / foodpanda | Integration layer, inbox, mapping, pricing column, stock, webhooks, retries, mock mode | Production connectors need official API access |
| 15 | Industry modules | Restaurant tables, kitchen tickets with pickup numbers, split bills; salon appointments and commissions; pharmacy batches, FEFO and Rx capture; hotel rooms, stays and folios | Tablet has tables and kitchen; salon, pharmacy and hotel screens are web only for now |
| 16 | Customers | Done (loyalty points column, no earning rules yet) | n/a |
| 17 | Reports | Sales, product, payment, financial, cashier, inventory, delivery; CSV | Dashboard report page with filters and CSV; PDF export not built |
| 18 | Expenses | Done, audited | Receipt attachment upload not added |
| 19 | Receipts and printing | Receipt data, reprint log | PDF receipt, share, OS printing (58/80 mm); direct Bluetooth ESC/POS not built |
| 20–21 | BIR-ready, X/Z readings | Sequences, journal, readings, grand total | n/a |
| 22 | Backup and restore | Device upload/download with checksum | Tablet backup to file/share and validated restore |
| 23 | Provider dashboard | All endpoints | Done in `apps/web/app/provider` |
| 24–25 | Owner and manager dashboards | All endpoints | Done in `apps/web/app/(business)` |
| 26 | Cashier POS mode | n/a | Done: cashier sees Sell, Sales, Shift, Reports only |
| 27 | Support and diagnostics | Tickets, owner-granted access, audited views | n/a |
| 28 | Security | See security.md | n/a |
| 29–30 | Database and API | Done | n/a |
| 32 | Download center | Version endpoints | Done: `/downloads` |
| 33 | Testing | See testing.md | n/a |

## Next phases

**Phase 2: Flutter POS (done, needs first compile).** `apps/pos`. See [pos-app.md](pos-app.md) for what is in it and what is left: variants/modifiers on the sell screen, direct Bluetooth ESC/POS, camera scanning, customer screen, desktop installers, Shorebird OTA.

**Phase 3: Next.js dashboards (done, needs first build).** `apps/web`. See [web-dashboards.md](web-dashboards.md). Left: report PDF export, richer charts, product images/variants editing, industry screens, provider billing.

**Added after phase 3 (done, see CHANGELOG 0.5.0 to 0.20.0).** Industry modules and 24 business types, sign-up wizard and trial, Google sign-in, Brevo email, HitPay payments, Business Builder and white label, staff access board, staff and payroll with My work, hourly pay and staff accounts, each business's own login page, owner dashboard with charts, expense tracker, price calculator, taxes page, and the public website.

**Not built yet, planned.** Customer credit (palista) with reminders, public booking page, daily summary by email or chat, recipe costing, quotations, job tickets, memberships. BIR accreditation of the software and Permit to Use for clients, and tax filing with a CPA partner: the software prepares the numbers, and nothing is filed from it today.

**Phase 4: hardening.** First real build of the web app and the Flutter app, then deployment. Review of SSS, PhilHealth, Pag-IBIG and tax tables by the tax partner. Replace the placeholder provider TIN, accreditation and PTU numbers on the website invoice. Load tests, R2 backup test, server-side feature checks, PO and transfer tests, receipt and attachment uploads, Queues instead of cron for integration jobs, retention jobs.

**After official API access:** implement the GrabFood and foodpanda connectors using the checklists in `docs/integrations/`.

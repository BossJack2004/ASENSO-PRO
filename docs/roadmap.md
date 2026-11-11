# Roadmap and PRD coverage

Status as of this commit. "API" means the server side exists and is tested unless the notes say otherwise. Anything that needs a screen is waiting for the apps.

## PRD sections

| § | Topic | API and data | Apps |
|---|---|---|---|
| 2 | Platforms and deployment modes | Mode stored per business; same data model for all modes | Not started |
| 3 | Stack and architecture | Workers, D1, R2, cron. Queues not used yet; cron covers retries. | n/a |
| 4 | Roles and permissions | Done: system roles, custom roles, backend enforcement, branch scoping | n/a |
| 5 | Onboarding | Register creates everything through step 7; later steps are settings | Wizard screens not started |
| 6 | Tenants and branches | Done | n/a |
| 7 | Licensing | Done: keys, plans, limits, signed offline tokens, provider controls | Device-side check uses `core/license.ts` |
| 8 | Standalone Android tablet | Data model and sync contract ready | Not started |
| 9 | Core POS | Sales, channels, split payments, discounts, SC/PWD, held orders | Not started |
| 10 | Shifts and cash | Done | n/a |
| 11 | Returns, refunds, voids | Done, with manager PIN approval | n/a |
| 12 | Products and inventory | Products, variants, modifiers, recipes, ledger, adjustments, counts, transfers, suppliers, POs, receiving | Images upload endpoint not added |
| 13 | Offline and sync | Server protocol done; device algorithm documented | Device implementation not started |
| 14 | GrabFood / foodpanda | Integration layer, inbox, mapping, pricing column, stock, webhooks, retries, mock mode | Production connectors need official API access |
| 15 | Industry modules | Module flags per business type; tables for restaurant tables and kitchen tickets | Kitchen display, tables, salon, hotel, pharmacy not started |
| 16 | Customers | Done (loyalty points column, no earning rules yet) | n/a |
| 17 | Reports | Sales, product, payment, financial, cashier, inventory, delivery; CSV | PDF export happens in the dashboard |
| 18 | Expenses | Done, audited | Receipt attachment upload not added |
| 19 | Receipts and printing | Receipt data, reprint log | Rendering, PDF, Bluetooth/USB printing in the apps |
| 20–21 | BIR-ready, X/Z readings | Sequences, journal, readings, grand total | n/a |
| 22 | Backup and restore | Device upload/download with checksum | Device backup UI |
| 23 | Provider dashboard | All endpoints | Not started |
| 24–25 | Owner and manager dashboards | All endpoints | Not started |
| 26 | Cashier POS mode | n/a | Not started |
| 27 | Support and diagnostics | Tickets, owner-granted access, audited views | n/a |
| 28 | Security | See security.md | n/a |
| 29–30 | Database and API | Done | n/a |
| 32 | Download center | Version endpoints | Page not started |
| 33 | Testing | See testing.md | n/a |

## Next phases

**Phase 2: Flutter POS (Android tablet first).** `apps/pos`. Port `packages/core` to Dart and run the same test cases as fixtures. Local SQLite with the same schema plus `pending_ops`. Screens: onboarding, product grid, cart, payment, digital receipt with PDF and share, held orders, shifts, sales history, inventory, customers, expenses, daily report, sync status, backup/restore. Optional Bluetooth/USB printing. Then desktop builds and Shorebird OTA.

**Phase 3: Next.js dashboards.** `apps/web`. Provider, Owner and Branch Manager dashboards on the existing endpoints, plus the web POS. Report PDF export, integration settings, download center.

**Phase 4: hardening.** Load tests, R2 backup test, server-side feature checks, PO and transfer tests, receipt and attachment uploads, Queues instead of cron for integration jobs, retention jobs.

**After official API access:** implement the GrabFood and foodpanda connectors using the checklists in `docs/integrations/`.

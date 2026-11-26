# Changelog

Every pull request adds an entry here before it is merged. Newest first. Dates are Manila time.

## 0.35.0 - 2026-11-26 (apps 0.5.1)

### Added: CPAlly books (sales go to CPAlly for VAT and BIR)
- **Connect once:** on the website go to **Taxes, Send sales to CPAlly** (or Integrations for plans without Taxes) and paste the CPAlly API key.
  - The key is checked with CPAlly first. The check sends an empty sale, which CPAlly refuses for missing fields, so nothing is recorded.
  - The key is then stored AES-GCM encrypted like other credentials. It is never shown again (only its last 4 characters) and never reaches a device or browser.
- **Every sale goes by itself:** sales from tablets, phones, the web POS and the kiosk are sent within a minute (new cron `* * * * *`).
  - Each sale carries its items (product code = SKU, else barcode, else a code from the product id), quantities, unit prices, discounts and our receipt number as the reference.
  - VAT businesses send VAT-inclusive prices.
  - Senior/PWD sales and VAT-exempt items are sent as **VAT Exempt** lines. An order shared with a senior is split into an exempt line and a vatable line, so CPAlly's VAT matches the receipt.
  - A sale fully on palista is sent as **Credit**.
- **Voids** go to `POST /v1/sales/void`. **Refunds** go to `POST /v1/credit-memos` with the original's line numbers.
- **No duplicates:** each item has a fixed Idempotency-Key (`ap-sale-<id>`, `ap-void-<id>`, `ap-refund-<id>`).
  - CPAlly busy or down (429/5xx): it tries again later, waiting longer each time.
  - Refused (422 and similar): it shows under **Needs a look** with CPAlly's reason and a **Try again** button.
  - Key revoked, missing access, or plan limit reached: sending stops, nothing is marked failed, and the owner sees what to do.
- **Options:** send sales from a chosen date; **Save as Verified** (counts for BIR right away; off by default); Pause/Resume; Check key; Use a new key; Disconnect.
- **Status everywhere money is:** Taxes shows the full panel (sent today, waiting, needs a look, latest sent with the CPAlly invoice number). Reports, Download data, X/Z readings and Expenses show one line with the same status. Expenses says plainly that CPAlly's API takes sales only.
- API: `GET/PUT/DELETE /api/v1/accounting/cpally`, `POST /api/v1/accounting/cpally/test`, `POST /api/v1/accounting/cpally/run`, `POST /api/v1/accounting/cpally/exports/:id/retry`. Migration 0034 (`accounting_links`, `accounting_exports`).

### Fixed (app 0.5.1)
- **The peso sign printed as a box (☒) on PDF receipts, quotes and slips.** The PDF's built-in font has no ₱, so the app now carries Work Sans (SIL Open Font License, `assets/fonts/OFL.txt`).
- **Receipt screen on phones:** the Share, Print and New sale buttons sat under the phone's own buttons. They now sit in a bar above them. The receipt is a centered card with a small "Sale saved" header and the change.
- **Kitchen pickup screen on phones:** it could only be closed by tapping anywhere, which nobody knew. It now has **Back to orders**, sizes that fit a phone, "Nothing ready yet" when empty, and the numbers being prepared shown as chips. Its buttons are **Show to customers** and **Orders to make**.
- **Header on phones:** the sync badge shows only its colored dot and icon (the words show on long-press), so the business name is no longer cut off.

### Changed: plain words in Settings (app)
- "Cloud & sync" is now **Online**. "Saving to the cloud…" and "Terminal T03" are now **Saving online…** and "Sales from this phone or tablet are on the website too". "Sync now" is **Save now**. Times read "Today, 10:55 PM".
- "License: full" is now **Subscription: Active**.
- Staff show their job (Owner, Manager, Cashier, Access set by the owner) instead of "custom access · cloud account".
- "Terminal code" is now **This device**.
- Scale: no more "Port", "baud" or "RS-232". The buttons are **Look for the scale**, **Try it** and **Save**.
- Backup explains that a connected device is already saved online.

### Tests
- New `apps/api/test/cpally.test.ts` with 9 tests, run against a stand-in CPAlly server:
  - A wrong key is refused, and the key is never returned.
  - One sale goes once.
  - A senior's sale goes as VAT Exempt, and Verified is sent only when it is turned on.
  - A refund becomes a credit memo and a void voids the sale.
  - 500 errors are retried and 422 errors wait for Try again.
  - A revoked key stops sending without marking sales failed.
  - A shared senior order is split into two lines.
- New `apps/pos/test/receipt_font_test.dart` checks that receipts use Work Sans.
- Totals: core 56, API 120, web 9, Flutter 68.

## 0.34.0 - 2026-11-26 (apps 0.5.0)

### Changed: selling with no pop-ups
- **Pay inside the cart.** Charge turns the cart into the payment panel; the old Payment screen is gone. Cash is picked first. One tap on **Exact** or on a bill that covers the total (for example ₱100, ₱200, ₱500, ₱1,000) saves the sale at once. Before: Charge, then a new screen, then Add payment, then Complete sale, then a Receipt screen (at least 4 taps and 2 screens).
- **Change shows in the cart.** After a sale the cart shows a check mark, the receipt number and the change in large orange digits, with Print, Share and See the receipt. The next sale starts by tapping a product. No Receipt screen opens on its own.
- **GCash, Maya, card, bank, QR Ph and palista** in a 3-column grid. The reference number, the last 4 card digits and the amount are typed right in the panel. A palista sale says inline that a customer must be picked first.
- **Split payments.** Type a smaller amount (for example ₱50 by GCash) and the rest stays due ("Still to pay") for any other method. Paid parts are listed with an X to remove them. A job order's deposit still counts first, and the prescription reference still shows when the cart has Rx medicine.
- **Keyboard.** Type the cash received and press Enter. Enter on an empty box pays the exact amount. Esc goes back to the order.
- **Discount, Senior/PWD, delivery and held orders open inside the cart, not as dialogs.**
  - Discount has one-tap 5%, 10%, 15%, 20% and 50% buttons, plus a % or ₱ box and Remove discount. Long-press an item for a discount on that item only.
  - Senior/PWD asks for the name, the ID number and how many share the order. It lists the claims already added, with a way to remove them.
  - Delivery asks for the name, mobile number, address and fee.
- **Hold takes one tap.** The order is saved as "Order N" with no naming box. **Held** (top of the cart) lists held orders with their time. Opening one while the cart has items holds those first, so nothing is lost. Deleting a held order asks for a second tap on the same row.
- **Clear has Undo.** Clear empties the cart at once and shows Undo, which puts back the items, discounts, SC/PWD, customer, delivery and table.
- **Phones** open the cart as a full page instead of a sheet over the products, with the payment inside it and **New sale** to go back.
- **Order buttons in a grid** (Discount, SC/PWD, To kitchen, Save to table, Split bill, Delivery, Hold), so they no longer run off the side of the cart.
- The quick guide now says "Tap Exact or the bill the customer gave".

### Added
- Settings, Printer: **Print the receipt after every sale** (off by default).
- A barcode the shop does not sell yet can be added on the spot from the sell screen: only the name and price are typed (owner and manager).
- Products: **Spreadsheet template** (CSV with Name, Category, Unit, Price, Cost, Stock, Low stock, Barcode, SKU), and a **Change prices** button.
- **Forgot PIN** on the PIN screen: an owner or manager approves, picks the person and sets a new 6-digit PIN. Staff from the website get it in the cloud too.
- A short first-use guide (3 steps, once per person) and a **Help** button (guide, help pages, email).
- The business logo at the top of PDF and printed receipts, and next to the business name in emails (`GET /api/v1/public/business/:slug/logo`).
- Emails carry the business's name and color with "Powered by AsensoPro". Buttons go through sign-in to the right page, words are plain, and every email uses one layout. Brevo works once the API key is pasted, and the test email gives a hint when it fails.
- Every push to `main` deploys automatically (tests, D1 migrations, API, web, website). See docs/deployment.md.
- Migration 0033: the 0.5.0 release rows for Windows and Android.

### Changed
- Every link uses **asensopro.online** (website, app, API, emails, installers).

### Fixed
- The cart's action row overflowed on narrow carts.
- Desktop installs bundle sqlite3 (`sqlite3_flutter_libs`), and if the local database still cannot open, the app shows the reason instead of a blank window.
- Removed two Filipino words that no screen used any more.

### Tests
- New `apps/pos/test/pos_checkout_test.dart` covers four things:
  - A cash sale with a ₱100 bill, with no dialog and no new screen.
  - A GCash part payment plus Enter for the rest.
  - Discount, Clear with Undo, and Hold with re-open.
  - The phone's full-page cart with New sale.
- 67 Flutter tests pass.

## 0.33.0 - 2026-11-20 (apps 0.4.0)

### Added
- Devices connect by an owner or manager signing in once on the device, or by QR (POST /devices/connect). Windows starts on sign-in, phones on the QR.
- Staff with a name and a 6-digit PIN only; jobs (Cashier, Cashier and stock, Kitchen, Stock keeper, Manager) set their access. Owners set or change PINs on the Staff page. PINs are unique within a business.
- Numbered setup guide on the dashboard; devices-used bar and how-it-works steps on Devices and Staff.
- Live sync: 20 s while busy, quick retries when offline, sync on resume; Live badge on Overview and today's Sales.
- Wholesale prices per product (migration 0030), combo meals, Today's prices screen, delivery details with a fee line, order numbers on receipts for cafes and fast food, Billing statement for freelancers.
- Self-order kiosk for the business's own touch screen or tablet (migration 0031); dine-in or takeout on menu orders; branded, one-at-a-time printable menu cards.

### Changed
- Sign-up is two steps. New PIN screen with the business's name, a clock and the team, keyboard entry and sign-in on the sixth digit. Menus that do not fit go under More; nothing is removed for any role. Order types, SC/PWD and Split bill follow the kind of business. The app is called AsensoPro (the data folder keeps its old name).

### Fixed
- Recipes, packs and combos edited on an existing product now reach the cloud.
- Items no longer show Out before their stock was ever counted.
- The menu on short windows (1280x700) no longer overflows.

## 0.32.0 - 2026-11-13 (apps 0.3.0)

### Changed
- Accounts are made on the website only. A new install of the app no longer shows a set-up form: it shows a QR code. The owner signs in on the website, opens Connect a device (`/connect`), scans the code with the camera (or types it), picks the branch, and the device loads the business, products and staff by itself. No server address, email, password or license key is typed on the device.
- Settings, Cloud & sync on a device that is not connected shows the same QR instead of the New cloud account and Join existing account forms. The sync status reads in plain words.
- Once a device is connected, business and receipt details come from the website and are read-only on the device.
- After signing in, the website returns to the page that was asked for with its query, so a scanned code survives the sign-in.

### Added
- API: `POST /device-pairings`, `POST /device-pairings/:id/claim`, `GET /device-pairings/by-code/:code`, `POST /device-pairings/approve`, and `PUT /auth/pin` (migration 0028). Codes last 10 minutes and are collected once, only by the device that asked.
- Website: PIN for the app in My account, and a PIN field while connecting a device for an owner who has none.
- The website's scanner works on any camera: the browser's own QR reader where it has one, `jsqr` elsewhere (iPhone, Windows, Mac).

### Fixed
- Staff made on the website with their own access (role `custom`) could not be saved on a device, which stopped the sync and kept cashiers and managers from signing in by PIN. The local staff table accepts them now (local schema 4).
- A new terminal could be refused with "terminal code already in use" after another terminal was revoked. The next free code is used.
- The device sent `0.1.0` as its app version on every heartbeat.

## 0.31.0 - 2026-11-13 (apps 0.2.0)

### Added
- Starter items: typical items and prices for each of the 39 business types (`packages/core/src/starters.ts`). Offered at web sign-up (on by default) and tablet setup, and as "Add sample items" on an empty Products page on web and tablet. Never duplicates.
- Tablet setup can add a first cashier with their own PIN.
- Bluetooth thermal printing on Android: Settings, Printer, with paper width, paired printer and a test page. ESC/POS bytes are built in Dart and tested; falls back to the print dialog.
- Update notice in the app for owners when a newer version is on the download page.
- Windows installer (`AsensoPro-Setup-x64-v0.2.0.exe`, per-user, no admin prompt, Start menu and desktop shortcuts, C++ runtime included) and a portable ZIP. Android APKs per CPU type: 25.7 MB and 21.6 MB instead of 78 MB.
- Filipino for cashier screens (sell, pay, receipt, shift, sales and tab names), switched on the PIN screen per device.
- Suki points: 1 point per ₱N set in Settings, taken back on void, given or used by hand on the Customers page.
- Daily summary email at 9 AM with yesterday's sales, payments and best sellers; off until the owner turns it on.
- Customer screen for the web POS (`/display`) on a second monitor: order lines, total, and "Salamat po" with the change.
- Website: English and Filipino pages for 12 kinds of business, hub pages, `sitemap.xml`, `robots.txt` (open to search and AI crawlers, app pages closed), `llms.txt`, Open Graph image, canonical and hreflang tags, and schema.org data built from the plans and the FAQ (`npm run site:generate`). Sign-up accepts `?industry=` from those pages.
- Tests: web alignment of every business type against the web menu, pages and tablet tabs and modules; checklist counts; starters; loyalty; daily summary; ESC/POS; update check; data folder move; Filipino strings. Core 54, API 95, web 6, app 47.
- Migrations 0026 (release 0.2.0 rows) and 0027 (loyalty rule, points notes, daily summary switch).

### Fixed
- Setup checklist steps for prices, quotes, job orders, plans, deposits, kitchen, bookings, batches, TIN and receipt header never ticked, so the card never went away. They now tick from real counts, and the owner can hide the list.
- Windows app kept its database under the folder it was started from, so a different shortcut or a new version showed an empty store. It now uses the Windows profile and moves 0.1.0 data on first run.
- Voiding a palista sale left the amount on the customer's balance.
- The tablet did not save "service" and "prescription required" on products it created.
- Cafés on the tablet were missing the Tables and Split bill modules the web gives them (generated file was out of date).
- The dashboard is `noindex`; only sign-up and downloads are open to search engines.

### Changed
- Windows program is now `AsensoPro.exe` with the window title "AsensoPro POS".

## 0.30.0 - 2026-11-12

### Added
- Digital menu: counter and table QR codes with printable cards; a phone menu with photos, sizes and add-ons; order codes as QR, Code 128 barcode and a short number. The cashier scans or types it on the web POS or the app, the customer pays, and only then does it go to the kitchen. Unpaid orders expire in an hour, with limits per phone and per branch, and a QR can be replaced.
- Menu orders page on the web and screen on the app.
- Plans now say which businesses they are for (`bestFor`) and what they add, on the website, sign-up and Subscription.
- Migration 0022. `docs/guides/digital-menu.md`. Tests: core 48, API 77.

### Changed
- Digital menu is part of Negosyo and up, and on by default for new cafes, restaurants, carinderias, fast food, kiosks, bars and resorts.

## 0.29.0 - 2026-11-12

### Added
- Weighing scale: live weight for kg, g and lb items on the app (Windows, macOS, Linux by USB or serial; Android by USB-OTG) and on the web POS (Chrome or Edge with serial access). Settings, Scale on the app with port, speed and a test. Add to order waits for a steady reading.
- Palista on the app: balances, overdue and over-limit, payments, limits and days to pay, reminders, history.
- Packs (sack, tray, case, bale): sell a pack at its own price and take base units out of stock; receiving packs adds base units on the app, the web and purchase orders.
- `docs/guides/scale-palista-packs.md`. Tests: core 48, API 76.

### Changed
- App: `flutter_libserialport` and `usb_serial` added for scales. The Receive screen lists packs.

## 0.28.0 - 2026-11-12

### Added
- Quotations on web and app: lines from products with editable prices, discount, valid-until, terms; A4 print and PDF with QR and conforme line; a link the customer opens to accept online; then sell at the POS (quoted discount allowed without discount rights), make a job order, or book the event.
- Event bookings on web and app: month calendar (web), upcoming list (app), deposits into the shift, same-day warning, confirmation slip and message, balance at the POS with the deposit counted.
- Scan opens quotations and bookings; public pages show the quote (with Accept) and the booking status.
- Migration 0021. `docs/guides/quotations-and-events.md`. Tests: core 47, API 75.

### Changed
- New construction supply businesses get the Quotations tab by default.

## 0.27.0 - 2026-11-12

### Added
- Container deposits for water refilling and LPG, on web and app: container types, deposit slips with QR, who holds how many, partial returns with damage deductions, cash-in and cash-out in the shift.
- Memberships for gyms and studios, on web and app: plans (each with its own product), new members paid at the POS, QR passes (print, PDF, phone link), check-in by scan with offline check-in from a saved list, renewals that keep paid days, visit-limited plans, reminders.
- Scan now opens deposit slips and member passes too; the public page `/t/<code>` shows a member's pass.
- Migration 0020. `docs/guides/deposits-and-memberships.md`. Tests: core 46, API 73.

## 0.26.0 - 2026-11-12

### Added
- Job orders for laundry, repair, printing and tailoring, on the web and in the app: drop-off with deposit, claim stub with QR (58/80 mm or PDF), status steps, ready message by SMS or Viber, and Charge and release at the POS with the deposit counted.
- Asenso Codes (`AP-JO-000123-XXXXXXXX`) and Scan: barcode scanner in the Sell search box, Scan button with camera on Android, iOS and macOS, and Scan a code on the web.
- Public status page `/t/<code>` for customers.
- "Deposit paid" payment method, used only at pick-up. Cash deposits go into the open shift as cash-in.
- Migration 0019. `docs/guides/job-orders-and-codes.md`. Tests: core 44, API 71.

### Changed
- App: `mobile_scanner` added; iOS minimum 15.5, macOS minimum 10.15; camera and photo permission texts on iOS; camera and network entitlements on macOS.

## 0.25.0 - 2026-11-12

### Added
- Markets group: meat, fish, gulay and fruit stalls, rice dealer, eggs and poultry, market dry goods. Also LPG dealer, ukay-ukay, catering and gym. 34 business types in all.
- Palista (utang): credit as a payment for a named suki on tablet and web, balances, limits, due days, payments, adjustments, reminders.
- Today's prices: bulk price editor with a percent raise and price history.
- Sell by weight or by peso amount on the tablet and web POS for kg, liter, meter and similar units.
- Download data: CSV or JSON for 13 data sets, filtered by date and branch, checked by permission and plan, and audited.
- Migration 0018. `docs/guides/business-types-and-gaps.md` lists each business type and its gaps. Tests: core 42, API 70.

## 0.24.0 - 2026-11-12

### Added
- Plans Libre ₱0, Tindahan ₱199, Negosyo ₱499, Asenso ₱999 and Pro ₱1,999 a month (yearly is ten months), plus Custom. Add-ons: 5 users ₱79, device ₱99, branch ₱199, Payroll ₱149.
- Change plan any time on Subscription: live price, prorated upgrades that keep the renewal date, cheaper plans that start at renewal, a hint when a higher plan is cheaper than add-ons, and a refusal when the choice is smaller than current use.
- Settings, Features: owners switch features on or off; features outside the plan show which plan has them. The Staff page suggests Payroll once there is staff.
- Sign-up: "I want to build my own", a feature picker, tablet screens with order, and setup questions that switch on matching features.
- Plan limits return `plan_limit` with the add-on and price; business tools are checked by plan (`plan_feature`, `feature_off`).
- Pricing section on asensopro.com with monthly and yearly prices, add-ons and Custom.
- Migration 0017. `docs/guides/plans-and-features.md`. Tests: core 41, API 69.

### Changed
- The free trial now has Pro limits so every feature can be tried. Older plans stay valid but are no longer sold.

## 0.23.0 - 2026-11-12

### Added
- Revenue page: monthly recurring revenue, collected per month with a chart, sign-ups, new paying and lost businesses.
- Trials to follow up: trials ending or just ended, with usage per business and call, email and +7 days actions.
- Announcements: post a message to every business or chosen ones, with an end date; businesses see it on top of every page and can close it.
- Usage and alerts: database size against the D1 limit, D1-stored photos and backups, row counts, busiest businesses, alert history. Nightly alert above 80%.
- PTU and tax service tracker: tasks per business with status, due date, reference and assignee; nightly alert for tasks due within 3 days; businesses see the status on their Taxes page.
- Admin alerts by email and Viber bot for demo requests, sign-ups, support tickets, storage and deadlines, with Connect Viber and a test button in Settings. Signed webhook `POST /webhooks/viber`.
- Migration 0016. Tests: API 68.

## 0.22.0 - 2026-11-12

### Added
- Admin console check: one API test opens every admin endpoint (overview, businesses, licenses, plans, devices, monitoring, tickets, payments, settings, audit, templates, emails, demo requests, staff, app versions). All answer.
- Business details page for Precodes: contact, license and days left, 30-day sales totals, sync errors, branches, staff, devices, tickets, payments, staff login link. Each view is audited.
- Demo requests page with follow-up status and notes, a menu entry, and a count on the Overview.
- Support replies both ways: Precodes replies (emailed with the new `support_reply` template) and businesses reply on their Support page. A business reply reopens the ticket.
- Precodes team list with 2FA status and last sign-in; disable or enable a staff member (sessions end on disable).
- Migration 0015, `docs/guides/admin-console.md`. Tests: API 67.

### Fixed
- The website demo form saved leads that no screen showed.
- Support tickets had no way to answer the business, and the business list had no detail view.
- Precodes staff could be added but not listed or disabled.

## 0.21.0 - 2026-11-11

Documents commit `0ebdef0` (pushed straight to main, no pull request).

### Added
- Deployment on Cloudflare: API Worker `asensopro-api` with D1 `asensopro-db`, Next.js app Worker `asensopro-app` (OpenNext), and the site on Pages `asensopro`. The site's `_worker.js` serves the landing page to visitors without a session, sends `/api/v1/*` to the API and everything else to the app, through service bindings. Current address: `asensopro.pages.dev`.
- `apiFetch` in `apps/web/lib/session.ts`: calls the API through the `API` service binding on Cloudflare, or `API_URL` locally.
- Migration 0014: `stored_blobs` (product photos and backups kept in D1 while R2 is off; backups up to about 1.8 MB), `demo_requests`, and version 0.1.0 rows for Windows, macOS, Android and iOS.
- `POST /api/v1/public/demo-requests` (the website form, 120 calls a minute per IP) and `GET /api/v1/provider/demo-requests`.
- `/downloads` page moved outside the signed-in area.
- Flutter platform folders for Android, iOS, macOS, Windows and Linux.

### Changed
- SQL helpers accept numbered parameters (`?1`, `?2`).
- Sign-up: website address gets `https://` added, the login link shows the real host, the last step checks name, email and password.

### Notes
- R2 is commented out in `apps/api/wrangler.toml`. Turn it on before photo and backup volume grows, since D1 has a 5 GB free limit.
- The secrets list was removed from `wrangler.toml`; it is in `docs/deployment.md`.
- The download rows point to `/pos` until real installers exist.

## 0.20.1 - 2026-11-11

### Documentation
- `docs/api.md`: endpoints for people and payroll, My work, shared-device PIN access, staff accounts and passwords, business login link and look, owner insights and taxes.
- `docs/database.md`: migrations 0010 to 0013.
- `docs/testing.md`: every test file with its count (core 37, API 66).
- `README.md`: current status and counts, links to the three newer guides and the site README.
- `docs/roadmap.md`: what was added after phase 3, what is planned and not built, and what phase 4 has to do.

## 0.20.0 - 2026-11-11

### Changed
- Site hero now presents AsensoPro as one account for the whole business: "Run your whole business from one app." It lists point of sale, stock, bookings, staff and payroll, expenses and BIR tax estimates.
- The hero receipt is now a sample invoice in the BIR layout: seller name, address, VAT REG TIN, MIN and serial number at the top, the word INVOICE, invoice number, VAT breakdown, senior and PWD fields, buyer fields, and the POS provider block at the bottom (AsensoPro by Precodes IT Solutions, TIN, accreditation number and dates, PTU number). Provider TIN, accreditation and PTU values are placeholders until the BIR issues them, and the caption says so.
- A CSS 3D receipt printer prints the invoice on load, with a "Print it again" button. Only `transform` is animated, so it runs on the compositor. Reduced motion shows the finished receipt.
- Sticky header, Features link in the nav.

### Added
- "Seven jobs you now do in one place" section (`#features`): tabs for Sell, Stock, Bookings, Staff and payroll, Money, Taxes and Your own brand, each with a short list and a small screen mock. Tabs scroll sideways on phones and work with arrow keys.
- Business table rows for construction supply and hardware, and for other business types.
- FAQ answers about the accountant and about staff seeing their own schedule and payslip. The BIR accreditation answer still says "Not yet".

### Fixed
- The hero had no side padding on phones.

## 0.19.0 - 2026-11-11

### Added
- Owner dashboard with live numbers (refreshes every 30 seconds while open): net sales, profit and margin, expenses with payroll, transactions and average sale, each against the period before; charts of sales, expenses and profit over time, best sellers, busiest hours, payment methods and expense kinds. Periods: today, 7 days, 30 days, this month, this year.
- Chart components (`components/charts.tsx`): time chart with crosshair tooltip, bar list, donut, busy-hours heatmap, KPI tile with count-up, live badge. Plain SVG, animated once, reduced motion respected, palette checked for color blindness.
- Expense tracker: month view, compared with last month, per day, biggest kind, input VAT, charts by day and kind, quick-pick kinds, VAT receipt with supplier and TIN.
- Price calculator: cost lines or a product, margin, markup or peso target, VAT, rounding, prices for in-store, e-wallet and delivery apps with fees, break-even count, save the price to the product.
- Taxes page: next BIR deadline, percentage tax or VAT by quarter, income tax estimate (graduated, 8% or corporate), VAT threshold progress, tax withheld from salaries, coming deadlines.
- API: `GET /insights`, `GET /tax/overview`, `PUT /tax/settings`; expenses take input VAT and supplier. Migration 0013. Tax and pricing math in `packages/core/src/tax.ts`.
- `docs/guides/owner-insights-and-tax.md`. Tests: core 37, API 66.

### Fixed
- `bg-page`, `border-line` and `ring-line` had no color defined, so those backgrounds and borders did not show. They are now in the theme.
- Link names `price-calculator`, `tax` and `insights` are reserved so no business takes them.

## 0.18.0 - 2026-11-11

### Added
- Each business's own staff login page at `app.asensopro.com/<link-name>/login`, with the business's logo, name and colors and a small "Powered by AsensoPro, by Precodes IT Solutions" line.
- Staff sign in only on their business's page. The main login is for owners and Precodes admins and sends staff to their page. Enforced by the API for password and Google sign-in.
- Link name picked at sign-up and changeable in Settings. Old names keep working and redirect.
- **Staff login page** card in Settings for owners: share or copy the link, change it, upload a logo, set the name staff see and two colors, with a phone preview. Colors too light for white text are refused.
- Business Builder: **Lock the look** so the owner cannot change it, and the business's staff login link.
- Staff account and password reset emails link to the business's page.
- Signing out or an expired session takes staff back to their business's page.
- Migration 0012, `packages/core/src/slug.ts` with tests, `docs/guides/business-login-link.md`. Tests: core 31, API 65.

## 0.17.0 - 2026-11-11

### Added
- Pay per hour, and paid hours per day for every staff member. Payroll uses both: hourly staff are paid for the minutes worked, and overtime, late, undertime, leave and holiday pay use the hourly value. The form previews the rate per hour, per day, per overtime hour and per cutoff.
- Owners and managers make staff accounts without typing a password. AsensoPro makes a temporary one, emails the person their name, role, branch and sign-in details (new `staff_invite` template), and shows it once to the owner.
- Reset password for a staff member (`POST /api/v1/users/:id/password`): signs them out everywhere and emails a temporary password (`staff_password` template). Managers cannot reset other managers. Nobody can reset the owner.
- Change your own password (`POST /api/v1/me/password`) on My account.
- Anyone signed in with a temporary password must choose their own first (`mustChangePassword` on `/auth/me`).
- Migration 0011: `hourly` rate type, `employee_profiles.hours_per_day`, `users.must_change_password`.
- Tests: core 28, API 64.

### Fixed
- On phones, the bottom tab bar no longer covers forms that open as a sheet. Sheets render at the top of the page, and their buttons stay at the bottom of the screen.

## 0.16.0 - 2026-11-11

### Added
- Staff system for every business: schedules with branch and station assignment, time in and out, daily time record, leave types and requests, holidays, cash advances, payroll runs, payslips, 13th month pay and monthly SSS, PhilHealth, Pag-IBIG and 1601-C totals.
- **My work** page on the website for every staff member, cashiers included.
- **People** section in the dashboard: Team, Schedules, Attendance and DTR, Leave and holidays, Payroll.
- **My work** tab on the tablet and desktop app. Time in and out works offline through the new `attendance_punch` sync operation. Schedule, DTR, leave, cash advances and payslips open after the staff member enters their PIN again.
- `POST /api/v1/kiosk/me`: lets a registered device run the self-service `/me` routes as one staff member after a PIN check. Limited to 30 calls per minute per IP.
- Migration 0010 and permissions `people.manage` and `payroll.manage`.
- Payroll math in `packages/core/src/payroll.ts` with tests.
- `docs/guides/staff-and-payroll.md` and preview images. Tests: core 26, API 62.

### Changed
- The tablet always shows My work, even when the Business Builder layout hides other tabs.

## 0.15.0 - 2026-11-11

### Added
- Site: "Download" section (`#devices`) with CSS 3D mockups of a laptop, an Android tablet and a phone running AsensoPro screens.
- The devices start tilted and stacked, then spread out and flatten as the visitor scrolls. They also tilt with the pointer.
- Platform tabs for Windows, Mac, Android, and iPhone and iPad. Choosing one brings its device forward, switches the laptop title bar between Windows and macOS, and shows that platform's requirements and download button.
- The page guesses the visitor's platform from the browser and opens that tab first.
- Dashboard numbers count up, the chart bars grow, and a "Sale synced" note appears once the section comes into view.
- Download buttons point to `https://app.asensopro.com/downloads#<platform>`.

### Notes
- Reduced motion turns off the scroll tilt, pointer tilt and counters. The devices show in their final layout.
- Tabs follow the ARIA tab pattern and work with the left and right arrow keys.

## 0.14.0, 2026-11-11: Staff access board for owners (PR #14)

### Added
- **Access** board per staff member in the owner dashboard: drag feature cards between Can use and Cannot use, quick-start sets (Cashier, Cashier who also handles stock, Supervisor, Stock keeper, Kitchen staff), save bar.
- 24 plain-language access cards in `packages/core/src/access.ts`, each mapped to permission codes and shown only when the business has the matching feature.
- `GET` and `PUT /users/:id/access`. Owner-only permissions cannot be given, the owner cannot be edited, and a manager cannot give what they do not have.
- `docs/guides/staff-access.md`. 2 API tests (API total 53).

### Changed
- Sync pull sends each staff member's effective permissions, and tablets use that exact list for PIN sign-in, so removals apply offline too.
- Tablet Expiry tab uses `inventory.view` instead of a tablet-only permission.

## 0.13.0, 2026-11-11: Business Builder, white label and feature gating (PR #13)

### Added
- **Business Builder** in the provider console: drag features on or off for one business, drag its tablet tabs into order or hide them, set its own name, colors and logo, preview it on a phone frame, apply starter setups or saved templates, save a setup as a template.
- Feature catalog in `packages/core/src/modules.ts` (19 features in 7 groups) with the tab each one adds, and `resolveTabs` shared by API, web and tablet.
- Migration 0009: `businesses.tablet_layout`, `businesses.brand`, `pos_templates`, permission `provider.builder.manage`.
- API: provider config and template endpoints. Industry endpoints refuse features a business does not have.
- White label on the web dashboard (CSS variables) and the tablet (theme, logo, name), with "Powered by AsensoPro".
- `docs/guides/business-builder.md` and preview images. 4 API tests (API total 51).

### Changed
- Tablet tabs follow the Business Builder order; Sell and Settings always stay.

### Fixed
- Sync pull sent business settings only on a full pull, so module changes from Settings never reached tablets. It now sends them whenever the business changed.

## 0.12.0, 2026-11-11: More kinds of business, every tablet screen redesigned, salon, pharmacy and hotel on the tablet (PR #12)

### Added
- 24 kinds of business in `packages/core/src/industries.ts`, including hardware and construction supply, auto parts, electronics, agrivet, school supplies and printing, water refilling, carinderia, food kiosk, bakery, bar, spa, laundry, repair shop, clinic and resort, plus **Something else** with the owner's own label.
- Migration 0008: `businesses.industry` and `industry_label`. Sign-up sends `industry`; the API maps it to a base type and starting modules.
- Web sign-up groups the choices (Stores, Food and drinks, Services, Health, Stay, Other) and asks for a label for Something else. The product form suggests units for the kind of business. Settings has a Delivery module and edits the custom label.
- Tablet setup with the same 24 choices (`scripts/gen-industries-dart.ts` writes `lib/core/industries.dart`).
- Tablet **Bookings** (salons, spas, clinics, laundries, repair shops), **Expiry** (pharmacies, agrivet, clinics) and **Rooms** (hotels, resorts), reading and writing the cloud.
- Sync entities `stay_checkout` and `appointment_status`, so a tablet closes a stay or booking after the sale even when it was offline. API test for both.
- `docs/brand/app-screens-preview.png`.

### Changed
- Tablet Products, Stock, Receive, Sales, sale detail, Shift, Settings and the size and add-on sheet redesigned with the shared brand widgets.
- Phones with more than five tabs show four and More.
- Provider console shows the kind of business, including custom labels.

## 0.11.0, 2026-11-11: App redesign for tablet, phone and desktop (PR #11)

### Added
- `lib/ui/widgets/brand.dart`: Panel, Pill, EmptyState, QtyStepper, ProductInitials, DashedRule and tabular number style.
- `docs/brand/app-design-preview.png`, an HTML drawing of the new sell, phone and PIN screens.

### Changed
- PIN screen: navy with the full logo, filling orange dots, large rounded keys.
- Sell screen: category pills, product tiles with initials when there is no photo, in-cart count badges, stock pills, empty states that say what to do.
- Cart: order type tabs, swipe to remove, quantity stepper, scrollable action row, receipt-style totals, animated total, 60 px Charge button. Phones get a sliding View cart bar.
- Payment: one large amount due or change figure, icon tiles for payment methods, Exact and bill quick buttons.
- Receipt: navy success banner with an animated check and the change.
- Tables, kitchen orders, pickup display, daily report and the top bar (sync status dot, cashier initials) restyled with the brand colors.

## 0.10.0, 2026-11-11: Google sign-in, Brevo email, HitPay payments, motion and free-tier savings (PR #10)

### Added
- Provider console **Settings & API keys**: Google, Brevo and HitPay keys stored encrypted, with setup steps, copy buttons, connection status and a test email button. Recent emails list.
- Continue with Google on login and sign-up. Known users are linked by verified email; new emails go to sign-up with name and email filled in.
- Forgot password and reset pages, with one-use links that expire in 30 minutes and end every session.
- Brevo emails: welcome, trial ending (3 days and 1 day), trial ended, password reset, payment received, plan active. Daily reminder cron at 09:00 Manila.
- HitPay: plan cards with Pay and activate on Subscription, signed webhook that creates and activates a license once, payment history for owners, Payments page for Precodes.
- Migration 0007: `platform_settings`, `users.google_sub`, `password_resets`, `email_log`, `payments`, permission `provider.settings.manage`.
- Skeleton loading for lists, number tiles and the first app load. Page entrance, sheet and toast motion that respects reduced motion.
- `docs/guides/platform-setup.md` and `docs/cloudflare-free-tier.md`.
- 8 API tests for settings, Brevo, Google, password reset, HitPay and reminders (API total 45).

### Changed
- New login page with a navy brand panel, Google button, show-password toggle and forgot-password link. Sign-up, forgot and reset share the same frame.
- Tablet theme matches the web: navy rail with the logo, white rounded cards, orange focus, fading tab changes, kitchen skeleton.
- Tablet sync is adaptive: 45 s when busy or a kitchen screen is open, 4 minutes when quiet, heartbeat every 30 minutes, push only when there is something to send.
- Web kitchen screen polls every 15 s instead of 5 s; tables and delivery orders every 30 s; none of them poll while the tab is hidden.
- The API checks a request's session, user, roles, branches, tenant and device in one D1 batch.

### Fixed
- The test D1 shim now returns rows for SELECT statements inside `batch()`, the same as D1.

## 0.9.0, 2026-11-11: Phone-first dashboards (PR #9)

### Added
- Bottom tab bar on phones with the four pages each role uses most, plus More for the full menu.
- Phone top bar with the page name, branch and user initials.
- "View cart" bar on the web POS for phones.
- Line icons in `components/icons.tsx`.

### Changed
- Tables turn into cards on phones across every page that uses `Table`.
- Dialogs open as bottom sheets on phones.
- Number tiles show two per row on phones.
- Larger touch targets: 44 px buttons, 36 px quantity buttons, 16 px input text.
- Fixed multi-column form grids on Licenses, Rooms, Purchases, Integrations, Products and Subscription now stack on phones.
- Softer card corners and a frosted top bar.

## 0.8.0, 2026-11-11: Logo and colors (PR #8)

### Added
- AsensoPro logo and mark in the web app sidebar, login and sign-up, the website header and footer, and the tablet setup and PIN screens.
- Favicons and app icons from the mark: `apps/web/app/icon.png`, `apple-icon.png`, `favicon.ico`; website `assets/`; tablet `assets/brand/` with a `flutter_launcher_icons` config.
- `docs/brand.md` with logo files, colors and usage.

### Changed
- Colors now come from the logo: navy #02205F and orange #FC5E00 across the web app, website and tablet theme. The green from 0.7.0 is gone except on success badges.
- The owner overview chart shows past days in navy and today in orange.

## 0.7.0, 2026-11-11: Dashboard polish (PR #7)

### Added
- Provider overview: paying businesses, trials, monthly recurring revenue, sign-ups in 7 and 30 days, trials to follow up this week with Extend 7 days, latest sign-ups, businesses by type, system health.
- Provider businesses: standing filters (paying, trial, ended, suspended) and a detail panel with contact details, website, extend and suspend.
- `GET /provider/overview` returns `trials_active`, `paying_businesses`, `signups_7d`, `signups_30d`, `trials_ending`, `recent_signups` and `by_type`.
- `GET /provider/businesses` returns plan, license end date, license id, contact number, address and website.
- Owner overview greets by first name and links to the sell screen.

### Changed
- App palette and font now match asensopro.com: navy sidebar, brand green, Bricolage Grotesque.
- Sidebar shows the user's name, initials and role. Group labels are sentence case.
- Login page has a split layout.

### Fixed
- The 7-day sales chart on the owner overview rendered empty bars.
- The authenticator app showed the old name "Precodes POS". It now shows AsensoPro.

## 0.6.0, 2026-11-11: AsensoPro brand, website, sign-up and trial (PR #6)

### Added
- Product name AsensoPro, by Precodes IT Solutions. Domains asensopro.com, app.asensopro.com and api.asensopro.com.
- Marketing site in `apps/site` with a receipt-first hero, business table, offline timeline, FAQ and demo form.
- Four-step sign-up: role, business type, details with website question, owner account.
- Migration 0006: `businesses.website`; the trial plan has no renewal grace, so selling stops on day 14.
- `POST /licenses/activate` and `GET /onboarding`.
- Trial banner, setup checklist per business type, license key entry in Subscription. Cashiers land on the sell screen.

## 0.5.0, 2026-11-11: Industry modules (PR #5)

### Added
- Migrations 0004 and 0005.
- Restaurant: tables, transfers, kitchen tickets with daily pickup numbers, kitchen and pickup screens, split bills.
- Salon: services with duration and commission, appointments without double booking, commissions report.
- Pharmacy: batches with expiry, first-expiry-first-out selling, disposal, Rx reference for prescription medicine.
- Hotel: rooms, check-in, folio charges, checkout.
- Tablet: Tables and Orders tabs, Send to kitchen, Save to table, Split bill, Rx field.

## 0.4.0, 2026-11-11: Photos, options and faster stock entry (PR #4)

### Added
- Product photos stored in R2, sizes and add-ons, barcode scan to receive deliveries, CSV and Excel product import.
- Migration 0003 and the guide `docs/guides/products-and-stock.md`.

## 0.3.0, 2026-11-11: Web dashboards (PR #3)

### Added
- Next.js dashboards for owners, branch managers and Precodes staff, plus the web POS.

## 0.2.0, 2026-11-11: Tablet POS (PR #2)

### Added
- Flutter POS that sells offline on one device and syncs to the cloud.

## 0.1.0, 2026-11-11: Foundation (PR #1)

### Added
- Shared business rules in `packages/core`, D1 schema, and the Cloudflare Workers API.

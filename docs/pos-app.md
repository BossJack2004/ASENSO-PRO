# AsensoPro app (Flutter)

`apps/pos` is the cashier app for Android tablets and phones, iOS, and Windows/macOS/Linux desktops. One tablet with no other hardware runs the whole basic POS (PRD section 8). Cloud sync is optional and can be turned on later without losing anything recorded before.

> Build status: this code was written without a Flutter SDK available, so it has not been compiled or run yet. The business rules are checked against the server by shared fixtures (see Tests below), but expect a round of compile fixes on the first `flutter analyze`. Report anything that fails and it will be fixed.

## First build

```bash
cd apps/pos
# Generates android/, ios/, windows/, macos/, linux/ folders. Run once.
flutter create --org ph.precodes --project-name precodes_pos --platforms=android,ios,windows,macos,linux .
flutter pub get
dart run flutter_launcher_icons   # app icons from assets/brand/app-icon-1024.png
flutter analyze
flutter test
```

Android release builds need internet permission for cloud sync. Add to `android/app/src/main/AndroidManifest.xml`, above `<application>`:

```xml
<uses-permission android:name="android.permission.INTERNET"/>
```

Build hardened release binaries with Ahead-of-Time (AOT) compilation, Dart symbol obfuscation (`--obfuscate --split-debug-info`), and the API's Ed25519 license public key so devices can verify license tokens offline without shipping readable source or symbols:

```bash
flutter build apk --release --obfuscate --split-debug-info=build/symbols/apk --dart-define=DEFAULT_API_URL=https://asensopro.pages.dev --dart-define=LICENSE_PUBLIC_JWK='{"kty":"OKP","crv":"Ed25519","x":"..."}'
flutter build windows --release --obfuscate --split-debug-info=build/symbols/windows --dart-define=DEFAULT_API_URL=https://asensopro.pages.dev --dart-define=LICENSE_PUBLIC_JWK='...'
```

On Windows PowerShell, `pwsh scripts/build-pos-release.ps1 -Target windows` runs the obfuscated release build, bundles the archive, and writes a `.sha256` checksum file.

Without the key, the app runs on a 14-day local trial and cannot validate cloud licenses.

Requirements: Flutter 3.27+, Dart 3.6+. Desktop tests need the SQLite library on the machine (preinstalled on macOS; `apt install libsqlite3-dev` on Linux; Windows uses the DLL bundled by `sqflite_common_ffi`).

## Layout

```
lib/
  main.dart                 Starts SQLite (FFI on desktop), opens the store, starts sync
  app_state.dart            Signed-in staff, cart, checkout
  core/                     Dart port of packages/core: money, cart (VAT, SC/PWD), payments, shifts, license, sync rules
  data/
    schema.dart             Local SQLite schema (same column names as the server)
    store.dart              Every local read and write; each sync-bound write queues its pending op in the same transaction
    models.dart             Business, Staff, Product, Customer, CartItem
    crypto_util.dart        PIN hashing (server-compatible PBKDF2), Ed25519 license verification
  sync/
    api_client.dart         HTTP client with single-use refresh tokens
    sync_service.dart       Push, pull, heartbeat, connect/disconnect, license evaluation
  receipts/receipt_pdf.dart Receipt as PDF: on-screen preview, share, print (58 mm / 80 mm)
  ui/screens/               Setup, PIN, Sell, Payment, Receipt, Sales, Shift, Products, Stock, Reports, Settings
test/
  core_test.dart            Cart parity with TypeScript, payments, shifts, license
  store_test.dart           LocalStore against real SQLite
```

## What a cashier can do

| Screen | Functions |
|---|---|
| Connect | First screen of a new install: a QR code and an 8-character code, nothing to fill in. Someone signed in on the website opens Connect a device, scans it and picks the branch; the app then loads the business, products and staff. Accounts are only made on the website. |
| PIN | Staff sign in with a 4 to 6 digit PIN and see the screens their role allows. Works offline. PINs are set on the website (My account, or Staff). |
| Sell | Product grid with photos, categories and search; tapping an item with sizes or add-ons opens a picker that enforces each group's limits; barcode scanners that type into the search box work (USB or Bluetooth HID); cart with quantity buttons; long-press a line for a line discount; order discount; Senior/PWD with ID number and group-meal share; order type; hold and resume orders. |
| Payment | Cash with quick bills and change, GCash, Maya, bank transfer (reference required), debit/credit card (last 4 digits only), split payments. |
| Receipt | Shown after every sale. Share as PDF (Messenger, Viber, email, Files) or print to any printer the OS knows. Never blocks the sale. |
| Sales | Day's sales, sale detail, reprint (marked as reprint #n), refund with manager PIN, void with manager PIN. Cashiers see only their own sales. |
| Shift | Open with starting cash, cash in/out with reason, close with counted cash, shows over/short. No cash drawer needed. |
| Products | Add, edit, archive; photos from camera or gallery; sizes and add-on groups with one-tap presets (Regular/Large, sugar, ice, add-ons, rice); categories; SKU, barcode, unit, cost, low-stock level; VAT-exempt flag; ingredients and recipes (a milk tea deducts pearls and a cup; an extra-pearls add-on deducts more); import from a CSV file. |
| Stock | On-hand list with low-stock filter; Receive delivery (scan each item with a barcode scanner, quantities add up, save once); stock in, stock out, damaged, expired, corrections. |
| Reports | Daily totals, payment breakdown, top products, expenses, X-reading, Z-reading (once per day, running grand total). |
| Settings | Business details, staff with roles and PINs, cloud connection and sync status, backup and restore. |

Roles on the tablet follow the server's system roles. Owners can do everything. Managers approve refunds, voids and shifts, and manage products and stock. Cashiers sell, hold orders, run shifts and take X-readings.

## Offline behaviour

The tablet is the source of truth for its own sales. Completing a sale writes the sale, items, payments, discounts, stock movements, cash movement, receipt number, journal entry and pending sync operation in one SQLite transaction. If the power goes out, either all of it is saved or none of it.

- Receipt numbers come from a local counter per document type (`SI-T01-00000001`). They are never reused.
- Pending operations stay until the server answers `applied`, `duplicate` or `conflict` for each one. Operations interrupted mid-sync go back to pending on the next start.
- Stock shown is the last cloud figure plus this device's unsynced movements. In standalone mode it is the device's full ledger.
- License: the app checks its signed token offline. In restricted mode the Charge button is disabled; history, reports, backup and sync still work.
- The device clock is compared with the last server time. A clock set back by more than an hour pauses selling until it is fixed.

The full protocol is in [offline-sync.md](offline-sync.md).

## From one tablet to the cloud

A device joins a business by QR code (`lib/ui/widgets/connect_panel.dart`, `apps/api/src/routes/pairing.ts`):

1. The app calls `POST /device-pairings` (no sign-in) and shows the returned link as a QR, with the code under it. Codes last 10 minutes.
2. On the website, Connect a device (`/connect`) reads the QR with the camera, or takes the typed code. The owner picks the branch and names the device. If they have no PIN yet they choose one there. `POST /device-pairings/approve` registers the terminal.
3. The app, which asks every 4 seconds while the code is on screen, collects its device id, license token and session once (`POST /device-pairings/:id/claim`), saves the business from the cloud, and runs a full sync.

The QR is a link to `/connect?code=…`, so a phone's own camera app opens the right page too, and Approve on this device instead opens it in the browser when the app and the owner's sign-in are on the same phone. The app never asks for a server address, email, password or license key.

A device that was set up on its own by an earlier version connects the same way from Settings → Cloud & sync. It keeps its terminal code, its local owner is linked to the account that approved it, and everything recorded so far uploads in the order it happened. Once connected, business and receipt details are changed on the website and sync down.

Staff created only on the tablet have no cloud login. Their sales upload under the owner's account; the receipt stored on the tablet keeps the original cashier name. Staff created in the dashboard sync down with their PIN hashes and can sign in on the tablet offline.

## Printing

`receipts/receipt_pdf.dart` builds one PDF used for preview, sharing and printing, so every copy matches. Printing goes through the OS print system (`printing` package): Android print services (many thermal printer vendors ship one), AirPrint, and desktop USB or network printers.

On Android, a paired Bluetooth thermal printer gets ESC/POS bytes directly (`hardware/escpos.dart` builds them, `hardware/receipt_printer.dart` sends them through `print_bluetooth_thermal`). Set it in Settings, Printer: pick the paper width (58 mm = 32 characters, 80 mm = 48), tap Find paired printers, choose one, and print a test page. Text is sent as plain ASCII (the peso sign prints as P) because cheap printers only know a basic code page. If the printer is off or out of range, Print falls back to the system print dialog and says so.

Not built yet: cash drawer kick. The web POS has a customer screen (`/display`) for a second monitor.

## Where data is kept

Android and iOS use the platform databases folder. Windows, macOS and Linux keep `precodes_pos.db` in the user's app-data folder (on Windows, `%APPDATA%` under the CompanyName and ProductName in `windows/runner/Runner.rc`; do not change those). Before 0.2.0 the desktop app kept it in `.dart_tool\sqflite_common_ffi\databases` under whatever folder it was started from; on first run 0.2.0 copies the newest such file it finds (start folder, app folder, and one or two folders deep in Desktop, Downloads, Documents and `C:\AsensoPro`). The old file is left in place.

## Releases

```
cd apps/pos
flutter build windows --release --obfuscate --split-debug-info=build/symbols/windows
flutter build apk --release --split-per-abi --obfuscate --split-debug-info=build/symbols/apk
cd ../.. && node scripts/stage-releases.mjs
```

`stage-releases.mjs` reads the version from `pubspec.yaml` (keep `lib/version.dart` the same; a test checks), adds the Microsoft C++ runtime DLLs next to `AsensoPro.exe`, builds `AsensoPro-Setup-x64-v<ver>.exe` with Inno Setup 6 (`windows/installer/AsensoPro.iss`, per-user install, no admin prompt), makes a portable ZIP, and writes the arm64 and armv7 APKs and `apps/site/releases/manifest.json`. Add a row to `application_versions` with a migration for each release.

The Android release is still signed with the debug key of the build PC. Before a Play Store listing, create an upload key; installs signed with a different key cannot update in place.

## Backup and restore

Backup copies the SQLite file after a WAL checkpoint, writes a SHA-256 next to it, and opens the share sheet (Google Drive, email, another phone). Restore checks that the file is a Precodes database and passes `PRAGMA integrity_check`, saves a safety copy of the current data, replaces the database, and asks for an app restart.

## Tests

| File | What it proves |
|---|---|
| `test/core_test.dart` | The Dart cart engine produces the same totals, VAT, SC/PWD amounts and per-line splits as the TypeScript engine for every case in `packages/core/fixtures/cart-cases.json`. Payment, shift and license rules match. |
| `test/csv_test.dart` | The Dart CSV reader gives the same result as the web one for an Excel-style export. |
| `test/store_test.dart` | A sale writes totals, stock, cash, numbering and its pending op together; numbers never repeat; refunds need an approver and cannot exceed what was sold; voids reverse stock and keep the original amounts; held orders and pending ops survive closing the database; the retry limit moves an op to requires-attention without deleting it; Z-reading once per day; backups validate; a sale with a size and add-ons prices correctly, deducts the add-on's ingredient, and sends the fields the API expects; CSV import creates, updates by SKU and loads opening stock. |

The TypeScript suite also checks the fixture file (`packages/core/test/core.test.ts`), so a change to the TS engine that is not mirrored in Dart shows up as a failing Dart test after regenerating fixtures with `npx tsx scripts/gen-cart-fixtures.ts`.

## Not in this version

- iOS-specific polish and App Store packaging; Shorebird OTA updates. Windows has an installer and the app shows a notice when a newer version is on the download page.
- Camera barcode scanning.
- Customer list screen (customers can be created through sync; SC/PWD details are typed at checkout).
- Kitchen tickets, tables and other industry modules.


## How often the tablet syncs

To stay inside the Cloudflare free plan (see [cloudflare-free-tier.md](cloudflare-free-tier.md)), the tablet syncs every 45 seconds while the counter was used in the last 10 minutes or the Orders screen is open, and every 4 minutes otherwise. A sale or a kitchen status change syncs at once. The license heartbeat runs every 30 minutes.

## Look

The tablet, phone and desktop app share the web app's palette and shapes. `lib/ui/theme.dart` holds the colors from the logo; `lib/ui/widgets/brand.dart` holds the shared pieces: `Panel` (white card), `Pill` (small status label), `EmptyState` (icon, title and next step), `QtyStepper` (− 2 +), `ProductInitials` (tinted square with the product's first letters when there is no photo), `DashedRule` (the receipt divider from asensopro.com) and `numStyle` (tabular figures so money lines up).

| Screen | Design |
|---|---|
| PIN | Navy screen with the full logo, orange dots that fill as digits are typed, large rounded keys, orange sign-in key |
| Sell | Search with scan hint, category pills, product tiles with photo or initials, an orange count badge on items already in the cart, stock pills (left, out) |
| Cart | Order name or table, Held orders and Clear (with Undo) at the top, order type tabs, swipe a line left to remove it, long-press for an item discount, quantity stepper, order actions in a grid (Discount, SC/PWD, To kitchen, Save to table, Split bill, Delivery, Hold), totals that read like the bottom of a receipt, a 60 px Charge button. Discount, SC/PWD, Delivery and Held orders open inside the cart, never as dialogs. Hold is one tap ("Order N") |
| Cart on phones | A navy View cart bar with the item count slides up from the bottom and opens the cart as a full page |
| Payment (inside the cart) | Charge turns the cart into the payment: one large number (amount due, Still to pay, or the change in orange), payment methods in a 3-column grid, big Exact and bill buttons that finish the sale in one tap, a large cash box (Enter pays, empty = exact, Esc = back), reference and last-4 fields inline, part payments listed with an X |
| After a sale | The empty cart shows a check mark that pops in, the sale number, the change in large orange digits, Print, Share and See the receipt; on phones New sale. Optional auto-print in Settings, Printer |
| Tables | Free and busy counts, white tiles for free tables, orange tiles for tables with an open order |
| Orders (kitchen) | Ticket cards with a large number, minutes waiting (red after 15), dashed divider, quantities in orange, green Ready state. The pickup display is navy with orange numbers. |
| Connect | Navy panel with the logo and three numbered steps; white card with the QR, the code, a countdown and Approve on this device instead. Stacked on phones |
| Products | Header with Category and Import CSV, search, one card list with photo or initials, pills for Service, Ingredient, Recipe, options and Rx. The form offers the units for the kind of business as chips. |
| Stock and Receive | Low-stock count filter, large quantities in a card list, low and negative pills; Receive delivery with scan field and a fixed bottom bar |
| Sales and sale detail | Day picker with total for the day, status pills (Paid, Voided, Refunded); detail with a large total and receipt-style items and payments |
| Shift | Open-shift card; open shift shows Expected in drawer large, then cash lines, Cash in, Cash out and Close |
| Settings | White tab bar with an orange indicator; business card with logo, kind of business and VAT |
| Size and add-ons | Photo or initials, price from, grouped choices, Add to order with the price |
| Bookings, Expiry, Rooms | See [guides/industry-modules.md](guides/industry-modules.md). Shown only when the module is on. |
| Daily report | Two number tiles, then Summary, payment methods, top products and expenses in cards. Skeleton while it loads. |

Tabs follow the order and hidden list set in the Business Builder (`Business.tabletLayout`); Sell and Settings always stay. A business brand (`Business.brand`) changes the app name, logo, buttons, side rail, tabs and focus color through `buildTheme(primary:, accent:)`; screens that use `brandNavy` directly for text keep the AsensoPro navy.

On phones with more than five tabs, the bar shows the first four and More, which lists the rest.

Motion is short and stops when the device asks for reduced motion.

`docs/brand/app-design-preview.png` and `docs/brand/app-screens-preview.png` are HTML drawings of the screens made to check the layout. They are not screenshots of the running app; compare it with real screenshots in Phase 4.

Bricolage Grotesque, the web font, is not bundled yet; add the font files to `assets/fonts/` in Phase 4 and register them in `pubspec.yaml`.

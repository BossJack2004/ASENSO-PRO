# Job orders, claim stubs and Asenso Codes

For laundry shops, repair shops, printing and tailoring. Turn it on in Settings, Features, under Job orders. It is on for new laundry, repair and school-supplies-and-printing businesses.

Works the same on the web dashboard and on the AsensoPro app (Android, iOS, Windows, macOS).

## The flow

1. **Drop-off.** Tap New job (app) or New job order (web). Enter the customer, mobile number, what they left, services from your product list with quantities (6.5 kg works), the ready-by time, and any deposit with how it was paid.
2. **Claim stub.** Saving prints a stub on the receipt printer (58 mm or 80 mm) or shares it as a PDF. The stub shows the job number, items, total, deposit, balance, a QR code, and a link the customer can open to check the status.
3. **Work.** Mark the job Being worked on, then Ready. Marking it ready opens a message to send by SMS, Viber or Messenger: name, job number, balance, and the status link.
4. **Pick-up.** Scan the stub, or open the job, and tap Charge and release. The job goes to the Sell screen. The deposit is counted first as "Deposit paid", the customer pays the balance, and the official receipt prints as usual. The job becomes Claimed.

A job can be cancelled until it is claimed. Claimed and cancelled jobs cannot be changed.

## Deposits and the cash drawer

A cash deposit taken at drop-off is added to the cashier's open shift as a cash-in, so the drawer count at closing matches. At pick-up the sale shows the deposit as a payment that adds no cash. If the numbers do not add up (for example a sale made offline uses more deposit than was paid), the sale is kept and the mismatch is written to the audit log as `sale.deposit_mismatch`.

## Asenso Codes

Every slip AsensoPro prints for later use has a code like `AP-JO-000123-K7F2Q9XM`:

| Part | Meaning |
|---|---|
| `AP` | It is an AsensoPro code |
| `JO` | Kind: JO job order. Coming next: DP deposit slip, MB membership pass, QT quotation, BK booking |
| `000123` | The number people say ("JO-000123") |
| `K7F2Q9XM` | 8 random characters, so codes cannot be guessed or made up |

Scanning:

- **Sell screen search box** (app and web): a USB or Bluetooth barcode scanner types the code and Enter. If it is an Asenso Code, the job opens instead of a product search.
- **Scan button**: on Job orders in the app, and Scan a code in the web menu. Phones, iPads and Macs can use the camera. Windows uses a scanner or typing.
- A code from another business is not found.

The public status page `asensopro.online/t/<code>` shows the business name, branch, job number, status, ready-by time and balance. It does not show the customer's name or number.

## API

| Method and path | What it does |
|---|---|
| `GET /api/v1/codes/:code` | What a scanned code is and its record (signed in) |
| `GET /api/v1/public/track/:code` | Public job status for the customer |
| `GET /api/v1/job-orders?branchId&status&q` | List; `status=open` means received, in progress or ready |
| `POST /api/v1/job-orders` | Create, with optional deposit |
| `GET /api/v1/job-orders/:id` | Detail, history, stub data, ready message |
| `PATCH /api/v1/job-orders/:id` | Change items, notes or ready-by; add to the deposit |
| `POST /api/v1/job-orders/:id/status` | received, in_progress, ready or cancelled |
| `POST /api/v1/job-orders/:id/claim` | Mark claimed after the pick-up sale (the app sends this through the offline queue as `job_order_claim`) |

Sales take `payments: [{ method: "deposit", amount }]` with `depositFrom: { type: "job_order", id }`.

## App build notes

- The app now uses `mobile_scanner` for the camera. iOS needs 15.5 or newer and macOS 10.15 or newer; the project files are updated.
- iOS has camera and photo permission texts, and macOS has the camera and outgoing network entitlements.

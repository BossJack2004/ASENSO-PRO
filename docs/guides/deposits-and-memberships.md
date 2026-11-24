# Container deposits and memberships

Both work on the web dashboard and in the AsensoPro app (Android, iOS, Windows, macOS). Each printed slip or pass has a QR with an Asenso Code, described in [job-orders-and-codes.md](job-orders-and-codes.md).

## Container deposits (water refilling, LPG)

Turn on **Container deposits** in Settings, Features. It is on for new water refilling and LPG businesses.

1. **Add container types** on the dashboard: name and deposit each, for example "5-gal round, ₱250" or "11 kg tank, ₱1,500".
2. **Deposit slip.** When a customer takes containers with a deposit, tap Deposit slip (app) or New deposit slip (web): customer, mobile, type, how many, how it was paid. The slip prints with a QR (`AP-DP-…`).
3. **Refills are normal sales.** A customer who swaps an empty for a full one pays only the refill. The deposit is not touched.
4. **Return.** Scan the slip (or find it), enter how many came back, any amount held back for damage, and how the refund is paid. Partial returns are fine; the slip stays open until all are back.

The page shows containers out, deposits held (money owed back), each slip, and who holds how many per type.

Money: deposits are held for the customer, not sales, so they do not appear on sales receipts or VAT. A cash deposit goes into the open shift as cash-in; a cash refund comes out as cash-out, so the drawer count stays right.

## Memberships (gym, dance studio, wellness)

Turn on **Memberships** in Settings, Features. It is on for new gym businesses.

1. **Plans** on the dashboard: name, price, days valid, and optional number of visits (for a 10-session card). Each plan creates its own service product, so it sells and prints like any item.
2. **New member.** Enter the name, mobile and plan, then Continue to payment. The Sell screen opens with the pass. The pass starts when the sale is recorded, so every payment has an official receipt. On the app this also works offline; the pass starts when the sale syncs.
3. **Pass.** Print it, share it as a PDF, or send the member the link `asensopro.online/t/<code>`. The link shows the member's first name, plan, status, valid-until date and the QR, so they can show it from their phone.
4. **Check-in.** Scan the pass at the front desk (Members, Scan pass to check in on the app; the front desk box on the web). The screen shows whether the pass is active, its days or visits left, and checks the member in. A second check-in on the same day asks first. A visit-limited plan counts down.
5. **Renew** or switch plan from the member's page; the Sell screen opens with the plan. Renewing early adds the new days after the current end date.
6. **Reminders.** "Ending in 3 days" lists who to remind; Send reminder opens a ready message for SMS or Viber.

Offline check-in: the app keeps the list of active passes, refreshed whenever Members is opened online. During a brownout a scanned pass is checked against that list and the check-in is queued to sync.

## API

| Method and path | What it does |
|---|---|
| `GET/POST /api/v1/container-types`, `PATCH /api/v1/container-types/:id` | Container types and deposit amounts |
| `GET /api/v1/container-deposits?q&status` | Slips, holders by customer, totals |
| `POST /api/v1/container-deposits` | New deposit slip |
| `GET /api/v1/container-deposits/:id` | Slip with returns |
| `POST /api/v1/container-deposits/:id/return` | Return containers and refund |
| `GET/POST /api/v1/membership-plans`, `PATCH /api/v1/membership-plans/:id` | Plans (creating one adds its product) |
| `GET /api/v1/memberships?filter&q` | active, expiring, expired, pending or all; counts and check-ins today |
| `POST /api/v1/memberships` | New member, pending until paid |
| `GET /api/v1/memberships/:id` | Member, visits, payments, reminder text |
| `POST /api/v1/memberships/:id/renew` | Renew or switch plan; the next sale pays for it |
| `POST /api/v1/memberships/:id/activate` | After the sale (`membership_activate` in the app's queue); the same sale never adds days twice |
| `POST /api/v1/memberships/:id/checkin` | Check in (`membership_checkin` when offline) |
| `POST /api/v1/memberships/:id/cancel` | Cancel |
| `GET /api/v1/memberships/offline-list` | Active passes for offline check-in |

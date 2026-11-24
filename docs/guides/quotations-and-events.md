# Quotations and event bookings

Both work on the web dashboard and in the AsensoPro app (Android, iOS, Windows, macOS). Each has an Asenso Code and QR (see [job-orders-and-codes.md](job-orders-and-codes.md)).

## Quotations

Turn on **Quotations** in Settings, Features. It is on for new hardware and construction supply, auto parts, electronics, printing, repair and catering businesses.

1. **Make it.** Customer, mobile, items from your product list (change quantity and price per line), a discount, valid-until date, terms and notes.
2. **Send it.** Send link opens a message with the quotation link for SMS, Viber, Messenger or email. Print A4 or share the PDF; the printout has a signature line for the customer's conforme and a QR.
3. **The customer accepts online.** The link `asensopro.online/t/<code>` shows the business, items, total, terms and an Accept button. They type their name and accept. The quote shows Accepted with their name and time. Expired quotes cannot be accepted.
4. **Then:**
   - **Sell now** opens the Sell screen with the quoted prices and the discount. The cashier does not need discount rights for the quoted discount, and only that exact amount. The quote becomes Done when the sale is saved (on the app, when it syncs).
   - **Make job order** (printing, repairs): the lines become a job order with a claim stub.
   - **Book the event** (catering): the lines become an event booking with the date and deposit.

A draft or sent quote can be edited. Once accepted it is locked; make a new one to change it. Job orders and bookings do not carry a discount yet, so a discounted quote is sold at the POS.

## Event bookings

Turn on **Event bookings** in Settings, Features. It is on for new catering, hotel and resort businesses.

- **Calendar** (web) with every booking by day; tap an empty day to book it. The app lists upcoming events by date.
- **Booking:** event name, date, time, venue, guests, customer, items, and a deposit with how it was paid. Cash deposits go into the open shift. Add more deposits later.
- **Same-day warning:** the booking shows other events on the same date.
- **Confirmation:** print a slip with the deposit received and a QR, or send the confirmation message.
- **On the day:** Charge balance opens the Sell screen with the lines; the deposit counts first as "Deposit paid", and the official receipt prints for the full amount. The booking becomes Done.
- **Cancel:** refunds of a deposit are given by hand and recorded as a cash-out in the shift.

## API

| Method and path | What it does |
|---|---|
| `GET /api/v1/quotations?status&q` | open, accepted, converted, declined or all; totals waiting and accepted |
| `POST /api/v1/quotations` | Create |
| `GET /api/v1/quotations/:id` | Detail, link and message |
| `PATCH /api/v1/quotations/:id` | Edit a draft or sent quote |
| `POST /api/v1/quotations/:id/status` | sent, accepted, declined or cancelled |
| `POST /api/v1/quotations/:id/to-job-order` | Make a job order |
| `POST /api/v1/quotations/:id/to-booking` | Make an event booking |
| `POST /api/v1/public/quotes/:code/accept` | The customer accepts from the link |
| `GET /api/v1/event-bookings?month=YYYY-MM` | Calendar month, or upcoming without `month` |
| `POST /api/v1/event-bookings` | Create with deposit |
| `GET /api/v1/event-bookings/:id` | Detail, same-day bookings, confirmation message |
| `PATCH /api/v1/event-bookings/:id` | Edit, move the date, add deposit |
| `POST /api/v1/event-bookings/:id/status` | confirmed or cancelled |
| `POST /api/v1/records/:type/:id/close` | After the sale: `quotation` becomes Done, `booking` becomes Done (`record_closed` in the app's queue) |

Sales take `fromQuote` (with an `orderDiscount` equal to the quote's discount) and `depositFrom: { type: "booking", id }`.

# Business types, what each one gets, and what is still missing

AsensoPro has 34 business types in 6 groups. Picking one at sign-up switches on the features below. The owner can switch any feature on or off later in Settings, Features, within what the plan allows.

Every business, whatever the type, gets: POS with BIR receipts, cash, GCash, Maya, card and bank payments, SC/PWD discounts, products and stock, shifts and Z-reading, expenses, reports, the tax dashboard, staff, attendance, leave and payroll (when Payroll is on), and Download data.

## New in 0.25.0

| Feature | Where | What it does |
|---|---|---|
| Palista (utang) | POS payment, web Palista page | Sell on credit to a named suki. Balance, credit limit, due days, payments, adjustments, overdue and over-limit flags, a reminder message to send by SMS, Viber or email |
| Today's prices | Web, Today's prices | Change many prices at once, or raise all by a percent. Every change is kept in price history, and tablets get the new prices on the next sync |
| Sell by weight or amount | Tablet and web POS | For products sold per kg, g, liter, ml, meter, foot, cu.m, ganta or cup: type the weight from the scale, tap 0.25 / 0.5 / 1 / 2, or type "₱100 worth" and the quantity is worked out |
| Download data | Web, Download data | CSV (opens in Excel and Google Sheets) or JSON for 13 data sets, by date range and branch. See below |

## Download data (exports)

Each file lists only what the user may see, and only data sets the plan includes. Money is in pesos. Ranges are up to 400 days. Every download is written to the audit log.

| Data set | Columns cover | Who can download |
|---|---|---|
| Sales | Receipt, date, branch, cashier, channel, totals, VAT, discounts, status | reports.view |
| Sale items | Each line: product, quantity, price, discount, net | reports.view |
| Payments | Method, amount, reference | reports.view |
| Products | SKU, name, unit, price, cost, category | products.view |
| Stock on hand | Branch, product, quantity, reorder level | inventory.view |
| Stock movements | Receive, sale, adjust, transfer, waste | inventory.view |
| Expenses | Date, category, amount, receipt | reports.financial |
| Customers | Name, contact, points, palista balance | customers.manage |
| Palista ledger | Charges, payments, adjustments, running balance | customers.manage |
| Shifts | Opening cash, expected, counted, over/short | shifts.approve |
| Attendance (DTR) | Time in, time out, hours, late | staff and payroll |
| Payslips | Gross, SSS, PhilHealth, Pag-IBIG, tax, net | staff and payroll |
| Audit log | Who did what and when | audit.view |

## By group

Legend: **Covered** is built and tested. **Gap** is not built yet.

### Markets (new group)

| Type | Covered | Gap |
|---|---|---|
| Meat stall (baboy, baka, manok) | Sell by kg or by peso amount, today's prices, palista for regular suki and carinderia buyers, waste entries for trimmings | Direct link to a digital scale (the weight is typed for now) |
| Fish stall | Same as meat; daily prices change every morning | Scale link; selling by piece and by kg for the same fish needs two products |
| Gulay and fruit stall | Kg, piece and bundle, today's prices, waste for spoiled stock | Scale link |
| Rice dealer | Kg, ganta, cup and sack products, palista, delivery as a channel | Converting one sack into kilos in stock (done as a stock adjustment today) |
| Eggs and poultry | Tray and piece, palista, waste for cracked eggs | Tray-to-piece conversion in stock |
| Dry goods and sari-sari in the market | Palista, today's prices, low-stock alerts | None major |

### Stores

| Type | Covered | Gap |
|---|---|---|
| Sari-sari, grocery, minimart | Barcodes, palista, low stock, suppliers, purchase orders | Load and e-wallet cash-in tracking |
| Hardware, construction supply | Meter, foot and cu.m by decimal, palista, suppliers, quotations customers accept online | Delivery receipts with signature |
| LPG dealer (new) | Delivery channel, palista, tank deposit slips with QR, refunds | — |
| Water refilling | Delivery, palista, gallon deposit slips with QR, who holds how many, refunds | — |
| Ukay-ukay (new) | Bale as stock in, piece prices, quick price edits | Bale cost split across pieces |
| Pharmacy | Batches and expiry, Rx flag, SC/PWD | FDA drug list import |
| Other stores | Standard store set | — |

### Food

| Type | Covered | Gap |
|---|---|---|
| Restaurant, café, fast food, carinderia | Tables, kitchen screen, recipes, modifiers, split bill | Online menu ordering |
| Catering (new) | Quotations, event calendar, booking deposits, balance at the POS | — |
| Bakery | Recipes, waste, daily prices | Production planning |

### Services

| Type | Covered | Gap |
|---|---|---|
| Salon, barbershop, spa | Appointments, staff per line, commissions in payroll | — |
| Laundry, repair, printing | Job orders with QR claim stubs, ready messages, deposits, public status link, palista | — |
| Gym (new) | Memberships with QR pass, check-in (offline too), renewals, reminders, palista | — |
| Clinic | Appointments | Patient records |

### Lodging and others

| Type | Covered | Gap |
|---|---|---|
| Hotel, inn, resort | Rooms, stays, folio, event and cottage bookings with deposits | Room reservations with deposit (rooms are booked at check-in) |

## Gaps in order of value

1. ~~Job orders and claim stubs~~ (done in 0.26.0, see [job-orders-and-codes.md](job-orders-and-codes.md)).
2. ~~Container and tank deposits~~ (done in 0.27.0, see [deposits-and-memberships.md](deposits-and-memberships.md)).
3. ~~Quotations~~ (done in 0.28.0, see [quotations-and-events.md](quotations-and-events.md)).
4. ~~Memberships with expiry and check-in~~ (done in 0.27.0).
5. ~~Booking deposits~~ (done in 0.28.0, event bookings).
6. Digital scale link over Bluetooth or USB for market stalls.
7. Palista screens on the tablet (balance and payments are web-only today; utang sales already work on the tablet, offline).
8. Unit conversion in stock (sack to kg, tray to piece, bale to piece).

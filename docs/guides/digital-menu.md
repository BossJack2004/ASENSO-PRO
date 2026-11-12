# Digital menu and QR ordering

For cafes, restaurants, carinderias, fast food, kiosks, bars and resorts. Turn on **Digital menu** in Settings, Features (on by default for new food businesses). Part of Negosyo and up.

## Set up

1. **Products** need a category, a price and, if you like, a photo. Sizes and add-ons show on the menu. Ingredients and items out of stock are hidden.
2. **Digital menu QR** (web menu, under Stock): make a **Counter QR**, or **QR for every table**. Each table's QR knows its table.
3. **Print all QR cards**: four cards per A4 sheet with the business name, the table and the QR. Cut and place them on tables or at the counter.
4. Per QR you can switch **View only** (menu without ordering), **Turn off**, or make a **New code**.

## How a customer orders

1. Scans the QR with the phone camera. The menu opens in the browser; no app or sign-in.
2. Picks items, sizes and add-ons, and taps **Get my order code**.
3. The phone shows a **QR**, a **barcode** and a **short number** (for example 123), the items and the total, with "Show this to the cashier and pay. Your order is made after payment."
4. The phone updates by itself to **Paid. Your order is being prepared.** once the cashier charges it.

## How the cashier takes it

Any of these, on the web POS or the app (Android, iOS, Windows, Mac):

- **Scan** the QR or barcode in the Sell search box (USB or Bluetooth scanner), or with the Scan button and the camera.
- **Type the number** (123 or OR-000123) in the Sell search box, on Scan a code, or on Menu orders.
- **Menu orders** lists orders waiting for payment, refreshing by itself; tap Charge.

The order opens on the Sell screen with the table, items and prices. The customer pays, the official receipt prints, and only then does the order go to the kitchen screen (when Kitchen screen or Order queue is on).

## Why fake orders do not get through

| Risk | What stops it |
|---|---|
| Someone photographs a table QR and orders from home | Nothing is made or recorded until it is paid at the counter. Unpaid orders expire after 60 minutes. |
| Many orders from one phone | One phone can have at most 3 unpaid orders open. |
| A flood of orders | A branch takes at most 60 unpaid orders at once; the menu then asks people to order at the counter. |
| A photo of a QR keeps going around | **New code** on that QR: the old one stops working and its unpaid orders are cancelled. Print the new card. |
| Changed prices on the phone | The server prices every order from the menu; prices from the phone are ignored. |
| Paid order scanned again | The code shows "already paid" and cannot be charged twice. |

## API

| Method and path | What it does |
|---|---|
| `GET /api/v1/menu-qr?branchId` | QR codes and their links |
| `POST /api/v1/menu-qr` | Counter QR (`label`), one table (`tableId`) or every table (`allTables`) |
| `PATCH /api/v1/menu-qr/:id` | `label`, `ordering`, `active` |
| `POST /api/v1/menu-qr/:id/replace` | New code; cancels unpaid orders of the old one |
| `GET /api/v1/public/menu/:token` | The public menu |
| `GET /api/v1/public/menu/:token/images/:imageId` | Product photo for the menu |
| `POST /api/v1/public/menu/:token/orders` | Place an order; returns number, code and total |
| `GET /api/v1/public/menu-orders/:code` | The customer's phone checks if it is paid |
| `GET /api/v1/menu-orders?branchId&q` | Orders for the cashier |
| `GET /api/v1/menu-orders/by-number/:n` | A typed number |
| `POST /api/v1/records/menu_order/:id/close` | Mark paid after the sale (`record_closed` in the app's queue) |
| `POST /api/v1/menu-orders/:id/cancel` | Cancel an unpaid order |

Codes use the `OR` kind of Asenso Code (`AP-OR-000123-XXXXXXXX`). The barcode is Code 128 (set B), from `code128B` in `packages/core/src/barcode.ts`.

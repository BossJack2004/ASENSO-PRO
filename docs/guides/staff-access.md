# Giving staff access

For business owners. Open **Staff & roles** in the dashboard and press **Access** next to a person. Drag a feature to **Can use** to allow it, or to **Cannot use** to take it away. The buttons Allow and Remove do the same on phones. Press **Save access**.

![Staff access board](../brand/staff-access-preview.png)

- The change applies on that person's next request; they do not need to sign out. Tablets update at their next sync, so PIN sign-in on a tablet follows the same access even offline.
- **Quick start** buttons fill the board with a common set; adjust from there before saving.
- Only features the business has are shown. If Bookings is not on for the business, the Bookings card does not appear.
- The owner always has full access and cannot be edited here.
- Business settings, staff and roles, branches, subscription, integrations and the audit log stay owner-only.
- A branch manager can open the board for staff in their branches and can only give access they have themselves.

## Features on the board

| Group | Feature | What it allows | Permissions | Shown when |
|---|---|---|---|---|
| Selling | Sell | Ring up sales, hold orders, see their own sales | `pos.sell`, `pos.hold`, `sales.view.own` | always |
| Selling | Give discounts | SC/PWD and regular discounts within the limit | `pos.discount.apply` | always |
| Selling | Override prices | Discounts above the limit and price changes | `pos.discount.override` | always |
| Selling | Ask for refunds | Start a refund for a manager to approve | `refunds.request` | always |
| Selling | Approve refunds and voids | Finish refunds and void sales | `refunds.approve`, `voids.approve` | always |
| Selling | Reprint receipts | Print or share a past receipt again | `receipts.reprint` | always |
| Selling | Customers | Add customers and SC/PWD IDs, see their history | `customers.manage` | always |
| Cash and shifts | Open and close shifts | Cash in, cash out, X-reading | `shifts.operate`, `readings.x` | always |
| Cash and shifts | Approve shifts | Check over and short, approve closed shifts | `shifts.approve` | always |
| Cash and shifts | End-of-day Z-reading | Close the day on a terminal | `readings.z` | always |
| Cash and shifts | Expenses | Record and void expenses | `expenses.manage` | always |
| Stock | See stock | View products and stock on hand | `inventory.view`, `products.view` | always |
| Stock | Adjust stock | Receive deliveries, count, record damaged or expired | `inventory.view`, `products.view`, `inventory.adjust` | always |
| Stock | Edit products | Add products, change prices, photos, sizes and add-ons | `products.view`, `products.manage` | always |
| Stock | Branch transfers | Send and receive stock between branches | `inventory.transfer` | transfers |
| Stock | Suppliers and orders | Supplier list, purchase orders, receiving | `suppliers.manage`, `purchases.manage` | purchasing |
| Reports | Branch reports | Sales reports and every sale in their branches | `reports.branch`, `sales.view.branch` | always |
| Restaurant | Serve tables | Open orders on tables, move them, send to kitchen | `tables.serve` | tables |
| Restaurant | Set up tables | Add, rename and remove tables | `tables.manage` | tables |
| Restaurant | Kitchen screen | See orders and mark them preparing, ready, served | `kitchen.view` | kitchen_tickets, order_queue, tables |
| Bookings | Bookings | Book, move and check out appointments | `appointments.manage` | appointments |
| Hotel | Front desk | Check guests in and out, add folio charges | `stays.manage` | rooms |
| Hotel | Set up rooms | Add rooms and change rates | `rooms.manage` | rooms |
| Delivery | Delivery orders | Accept and prepare GrabFood and foodpanda orders | `integrations.orders` | delivery_platforms |

## Quick start sets

| Set | Features |
|---|---|
| Cashier | Sell, Give discounts, Open and close shifts, Customers, Serve tables, Kitchen screen, Bookings, Front desk |
| Cashier who also handles stock | Sell, Give discounts, Open and close shifts, Customers, Adjust stock, Serve tables, Kitchen screen, Bookings, Front desk |
| Supervisor | Sell, Give discounts, Override prices, Ask for refunds, Approve refunds and voids, Reprint receipts, Customers, Open and close shifts, Approve shifts, End-of-day Z-reading, Expenses, Adjust stock, Edit products, Branch reports, Serve tables, Set up tables, Kitchen screen, Bookings, Front desk, Delivery orders |
| Stock keeper | Adjust stock, Edit products, Branch transfers, Suppliers and orders |
| Kitchen staff | Kitchen screen |

## How it is stored

Saving sends the full list of permissions. The API compares it with the person's role and stores only the differences in `user_permissions` (granted 1 adds, granted 0 removes). Changing the person's role later keeps those differences. Permissions that no card covers are kept as they were. See `packages/core/src/access.ts` for the cards.

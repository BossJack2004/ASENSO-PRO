# Industry modules

Each business turns modules on in Settings. New businesses get defaults from their type: restaurants get tables and kitchen tickets, cafes get kitchen tickets, salons get appointments, hotels get rooms. Migrations 0004 and 0005 add the tables and permissions.

## Restaurant and fast food

- **Tables.** Add tables in the Tables screen (web or tablet). Tap a free table, enter the guest count, then ring items. "Save to table" parks the order as a held order linked to the table. Long-press a table on the tablet, or use Transfer on the web, to move the order.
- **Kitchen tickets.** "Send to kitchen" sends only the items not sent yet. Each ticket gets a daily number that starts at 1 each Manila business day. Fast food counters use the same number as the pickup number.
- **Kitchen screen.** Tickets move forward only: new, preparing, ready, served. The pickup display lists ready numbers in large type.
- **Split bill.** Tick the lines to pay now. The rest stays on the table.
- The tablet works offline. It numbers tickets with a local counter and syncs them as `kitchen_ticket` and `kitchen_ticket_status` ops.

## Salon and services

- Mark a product as a service and set its duration and commission percentage.
- Book in Appointments. The API refuses a booking that overlaps another one for the same staff member.
- Opening an appointment in the POS fills the cart. Each service line records the staff member, and the commissions report totals their share per day range.

## Pharmacy

- Turn on "Track batches" for a product and receive stock per batch with a lot number and expiry date.
- Sales take stock from the batch that expires first and skip expired batches. Voids return stock to the same batch.
- Products marked "Rx required" block the sale until the cashier enters a prescription reference. The reference is stored on the sale.
- Batches & expiry lists batches expiring within a chosen number of days. Dispose writes off the remaining quantity.

## Hotel

- Creating a room also creates a "night" service product priced at the room rate.
- Check a guest in to start a stay. Add charges (minibar, laundry) to the stay at any time.
- The folio counts nights in Manila calendar days. Paying the folio in the POS creates a normal sale, then the stay is checked out and the room is freed.

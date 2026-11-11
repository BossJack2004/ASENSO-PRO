# Industry modules

## Kinds of business

Sign-up (web and tablet) offers these choices. Each maps to one of nine base types that reports and older screens group by, and switches on a starting set of modules. Owners can change modules later in Settings. **Something else** asks the owner to type their own kind of business, which then shows on their dashboard and in the Precodes console.

| Group | Choice | ID | Base type | Modules on at start | Units offered first |
|---|---|---|---|---|---|
| Stores | Grocery, sari-sari or minimart | `grocery` | grocery | barcode, bulk_pricing, purchasing | pc, pack, kg, box |
| Stores | Retail shop or boutique | `retail` | retail | barcode, variants, transfers | pc, pair, set |
| Stores | Hardware and construction supply | `construction_supply` | retail | barcode, bulk_pricing, purchasing, transfers, delivery | pc, bag, m, kg, ft, sheet, box, liter, cu.m |
| Stores | Auto parts and motor shop | `auto_parts` | retail | barcode, purchasing, variants | pc, set, liter |
| Stores | Gadgets, phones and electronics | `electronics` | retail | barcode, variants, transfers | pc, set |
| Stores | Agrivet, feeds and farm supply | `agrivet` | retail | barcode, bulk_pricing, purchasing, batches, expiry | sack, kg, pc, bottle |
| Stores | School supplies and printing | `school_supplies` | retail | barcode, variants | pc, ream, page, set |
| Stores | Water refilling station | `water_refilling` | retail | delivery | gallon, container, liter |
| Food and drinks | Cafe, coffee or milk tea | `cafe` | cafe | variants, modifiers, recipes, order_queue, kitchen_tickets | cup, pc |
| Food and drinks | Restaurant | `restaurant` | restaurant | tables, kitchen_tickets, modifiers, split_bill | order, pc, plate |
| Food and drinks | Carinderia or canteen | `carinderia` | restaurant | kitchen_tickets, order_queue | order, cup, pc |
| Food and drinks | Fast food | `fast_food` | fast food | combos, kitchen_tickets, pickup_numbers | order, pc |
| Food and drinks | Food cart or kiosk | `food_kiosk` | fast food | modifiers, order_queue | order, cup, pc |
| Food and drinks | Bakery or pastry shop | `bakery` | cafe | variants, recipes, barcode | pc, box, dozen |
| Food and drinks | Bar or grill | `bar` | restaurant | tables, kitchen_tickets, split_bill | bottle, glass, bucket, order |
| Services | Salon or barbershop | `salon` | salon | appointments | service, pc |
| Services | Spa, massage or wellness | `spa` | salon | appointments | session, service |
| Services | Laundry shop | `laundry` | other | appointments | load, kg, pc |
| Services | Repair and service shop | `repair_shop` | other | appointments | job, pc, hour |
| Health | Pharmacy or drugstore | `pharmacy` | pharmacy | batches, expiry | pc, box, bottle, strip |
| Health | Clinic, dental or vet | `clinic` | salon | appointments, batches, expiry | consultation, service, pc |
| Stay | Hotel or inn | `hotel` | hotel | rooms | night, pc |
| Stay | Resort or private pool | `resort` | hotel | rooms, tables, kitchen_tickets | night, day, pc |
| Other | Something else | `custom` | other | none | pc, service |

The list lives in `packages/core/src/industries.ts`. After changing it, run `npx tsx scripts/gen-industries-dart.ts` so the tablet gets the same list.

### Hardware and construction supply

- Products are sold by piece, bag, meter, foot, kilo, sheet, box, liter or cubic meter. The product form offers these units first.
- Bulk pricing, supplier purchase orders, stock transfers between branches, and deliveries start switched on. Add delivery as a service product (for example "Delivery within town") so it appears on the receipt.


Each business turns modules on in Settings. New businesses get defaults from their type: restaurants get tables and kitchen tickets, cafes get kitchen tickets, salons get appointments, hotels get rooms. Migrations 0004 and 0005 add the tables and permissions.

## Restaurant and fast food

- **Tables.** Add tables in the Tables screen (web or tablet). Tap a free table, enter the guest count, then ring items. "Save to table" parks the order as a held order linked to the table. Long-press a table on the tablet, or use Transfer on the web, to move the order.
- **Kitchen tickets.** "Send to kitchen" sends only the items not sent yet. Each ticket gets a daily number that starts at 1 each Manila business day. Fast food counters use the same number as the pickup number.
- **Kitchen screen.** Tickets move forward only: new, preparing, ready, served. The pickup display lists ready numbers in large type.
- **Split bill.** Tick the lines to pay now. The rest stays on the table.
- The tablet works offline. It numbers tickets with a local counter and syncs them as `kitchen_ticket` and `kitchen_ticket_status` ops.

## Salon and services

- Mark a product as a service and set its duration and commission percentage.
- On the tablet, **Bookings** shows the day's appointments with day chips, a Book button, status changes (arrived, in service, no-show, cancel) and **Charge**, which puts the service in the cart. Paying it marks the booking done, even if the tablet is offline at that moment.
- Book in Appointments. The API refuses a booking that overlaps another one for the same staff member.
- Opening an appointment in the POS fills the cart. Each service line records the staff member, and the commissions report totals their share per day range.

## Pharmacy

- Turn on "Track batches" for a product and receive stock per batch with a lot number and expiry date.
- Sales take stock from the batch that expires first and skip expired batches. Voids return stock to the same batch.
- Products marked "Rx required" block the sale until the cashier enters a prescription reference. The reference is stored on the sale.
- Batches & expiry lists batches expiring within a chosen number of days. Dispose writes off the remaining quantity.
- On the tablet, **Expiry** shows the same list with 30, 60 and 90-day filters, receives a new batch, and disposes expired stock.

## Hotel

- Creating a room also creates a "night" service product priced at the room rate.
- Check a guest in to start a stay. Add charges (minibar, laundry) to the stay at any time.
- The folio counts nights in Manila calendar days. Paying the folio in the POS creates a normal sale, then the stay is checked out and the room is freed.
- On the tablet, **Rooms** is a board of every room with Check in, Add charge, Cleaning, Mark ready and **Check out**, which loads the folio into the cart at the folio prices. Paying it checks the guest out once the sale syncs.
- Bookings, Expiry and Rooms need the cloud because every device shares them. Without a connection they say so; selling still works offline.

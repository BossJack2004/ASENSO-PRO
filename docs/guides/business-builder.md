# Business Builder

For Precodes staff. Open **Businesses** in the provider console, click a business, then **Open Business Builder**. One page sets what that business can use and how its app looks. Changes take effect when you press **Save**.

![Business Builder](../brand/business-builder-preview.png)

## Features

Drag a feature from the **Feature library** into **On for (business)**, or press **Add**. Drag it back, or press **Remove**, to switch it off. Selling, sales history, shifts, products, stock and reports are always on.

A feature that is off is closed in three places:

- The web dashboard hides its pages.
- The tablet hides its tab.
- The API refuses its endpoints with "(feature) is not switched on for this business. Ask Precodes IT Solutions to add it." This stops a business from using a feature it has not paid for, even through the API.

| Group | Feature | ID | Tablet tab | What it does |
|---|---|---|---|---|
| Selling | Barcode scanning | `barcode` |  | Scan to sell and to receive deliveries |
| Selling | Sizes and variants | `variants` |  | Small, medium, large; colors; models |
| Selling | Add-ons | `modifiers` |  | Extra shot, less sugar, extra rice |
| Selling | Combo meals | `combos` |  | Bundles sold at one price |
| Selling | Wholesale pricing | `bulk_pricing` |  | Lower price by quantity |
| Selling | Split bill | `split_bill` |  | Each guest pays their own items |
| Food service | Tables | `tables` | Tables | Table map, open orders per table, transfers |
| Food service | Kitchen screen | `kitchen_tickets` | Orders | Send orders to the kitchen with daily numbers |
| Food service | Order queue | `order_queue` | Orders | Counter queue for cafes and kiosks |
| Food service | Pickup display | `pickup_numbers` |  | Big ready numbers for customers |
| Food service | Recipes | `recipes` |  | Selling a drink deducts its ingredients |
| Bookings and services | Bookings | `appointments` | Bookings | Appointments by staff, no double booking, commissions |
| Stock | Supplier orders | `purchasing` |  | Purchase orders and partial receiving |
| Stock | Branch transfers | `transfers` |  | Move stock between branches |
| Stock | Deliveries | `delivery` |  | Delivery as a service on the receipt |
| Health | Batches | `batches` | Expiry | Stock by lot, first to expire sells first |
| Health | Expiry alerts | `expiry` | Expiry | Lists what expires in 30, 60, 90 days |
| Stay | Rooms and stays | `rooms` | Rooms | Room board, check-in, folio, check-out |
| Channels | GrabFood and foodpanda | `delivery_platforms` |  | Delivery orders in one inbox |

## Tablet and phone tabs

Drag the tabs into the order the counter staff should see, or use the arrows. **Hide** removes a tab without switching its feature off; hidden tabs appear as buttons to bring them back. Sell and Settings cannot be hidden. On phones the first four tabs show and the rest go under More.

## White label

- **Name shown in the app** replaces "AsensoPro" in the dashboard sidebar, the tablet top bar, the PIN screen and the browser tab.
- **Main color** and **Accent** recolor the dashboard (sidebar, buttons, headings, charts) and the tablet (buttons, side rail, focus, tabs). Status colors such as green Paid and red Expired stay the same so they keep their meaning.
- **Upload logo** takes a PNG, JPEG or WebP under 200 KB. It shows in the sidebar, the phone top bar, the tablet rail and the PIN screen.
- "Powered by AsensoPro" stays on every white-labelled screen. **Use AsensoPro look** clears all four settings.
- The login page at app.asensopro.com stays AsensoPro-branded, because every business signs in there.

![A white-labelled dashboard](../brand/white-label-preview.png)

## Templates

- **Apply a template** offers your saved templates and a starter setup for each kind of business. Applying replaces the features and tab order on screen; press Save to keep them.
- **Save this setup as a template** stores the features and tab order under a name, such as "Hardware store with delivery". Branding is not part of a template, because it belongs to one business.

## How changes reach devices

Saving writes a change-feed entry for the business. Each tablet's next sync pull (within 45 seconds when busy, 4 minutes when quiet) brings the new features, tab order and brand, and the app redraws. The dashboard picks them up on the next page load. The API checks features from a 30-second cache per Worker instance.

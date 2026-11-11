# Setting up products and stock

For business owners and managers. Every step works on the tablet app. The web dashboard does the same things with a bigger screen.

## Fastest start: import your list

If your products are already in Excel or Google Sheets:

1. Make sure the first row has column names. These are recognised: **Product** (or Name, Item, Pangalan), **SKU** (or Code), **Barcode**, **Category**, **Price** (or SRP, Presyo), **Cost** (or Puhunan), **Unit**, **Stock** (or Qty, Bilang), **Min stock**.
2. Save as CSV (File → Save As → CSV in Excel; File → Download → CSV in Google Sheets).
3. Tablet: Products → Import CSV. Dashboard: Products → Import from Excel / CSV (pick a branch first if the file has stock).
4. Check the summary and tap Import.

Rows with the same SKU or barcode as an existing product update it, so you can fix prices in Excel and import again. Rows with a missing name or price are skipped and listed so you can fix them. The dashboard has a sample file to start from.

## Adding one product

Products → + Product. Only the name and selling price are required.

- **Cost**: fill this in to see profit in reports.
- **Barcode**: scan it into the field, or leave it empty if you sell by tapping.
- **Unit**: pc, kg, g, L. For rice sold per kilo, set kg; the cashier can enter 0.25.
- **Low-stock alert at**: the number that turns the item red on the Stock screen.
- **Track stock**: turn off for services or items you do not count.
- **Photos**: Camera or Gallery. Photos are resized on the device so they load quickly. They appear on the sell screen.

## Sizes, sugar level, add-ons

Open a product and scroll to **Sizes, sugar level, add-ons**. Tap a preset to fill in common choices, then change the names and prices:

| Preset | Fills in |
|---|---|
| Sizes: Regular / Large | Two sizes; Large +₱20 |
| Sugar level | 0% to 100%, customer must pick one |
| Ice level | No ice, Less ice, Regular ice, must pick one |
| Add-ons (up to 3) | Pearls, Nata, Cream cheese with prices, optional |
| Rice choice | Plain, Garlic +₱10, Extra +₱20, must pick one |

Use **+ Size** or **+ Option** for anything else (sauce, doneness, flavor). For each group you choose whether the customer must pick, and how many they can pick.

When the cashier taps the product, a picker shows these choices. The Add button stays disabled until every required group has a choice. The price shown includes everything picked.

**Stock for add-ons**: in the dashboard an option can use an ingredient (for example, Extra pearls uses 30 g of Pearls). Selling it then deducts that ingredient automatically.

## Receiving a delivery

Stock → **Receive delivery**.

1. Scan each item with a barcode scanner. Scanning the same item again adds one more. No scanner? Type part of the name and press Enter.
2. Correct any quantity by tapping it.
3. Enter the supplier or delivery receipt number.
4. Tap **Add to stock**.

Everything is saved as one delivery. On the dashboard you can also use Suppliers & purchases to order first and receive against the order (partial deliveries are fine).

## Counting stock

Dashboard: Inventory → **Physical count**. Type what you counted for each item; leave blank to skip. The system records the difference. Nothing is overwritten; the history shows the count.

Tablet: Stock → tap an item → Correction, with a reason.

## Examples by type of business

**Sari-sari store or minimart.** Import your price list with barcodes. Use Receive delivery with a scanner when stock arrives. Set low-stock levels on fast movers. No options needed.

**Milk tea or coffee shop.** Create ingredients (pearls, cups, milk, tea) with "This is an ingredient". Give each drink a recipe and the Sizes, Sugar, Ice and Add-ons presets. Receive ingredients, not drinks; selling a drink deducts its ingredients.

**Carinderia or restaurant.** Turn off Track stock for cooked dishes, or give them recipes if you want ingredient tracking. Use the Rice choice preset and add groups for sauces or doneness.

**Retail (clothes, hardware).** Use sizes for S/M/L or lengths. Import from your supplier's list. Use barcodes or SKUs for scanning.

## Still to come

Tables and kitchen tickets for restaurants, and appointment booking for salons, are planned but not built yet.

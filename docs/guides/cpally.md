# CPAlly: your sales in your BIR books

For owners. AsensoPro sends every sale, void and refund to your CPAlly account. CPAlly then does the VAT, invoice numbers, accounting entries and BIR reports. You do not type sales twice.

## Connect (once)

1. In CPAlly, open **Developers, API Keys, Create key**.
   - Name it "AsensoPro".
   - Tick **Create sales**, **Void sales** and **Credit memos**.
   - Copy the key. It starts with `cpk_live_` and CPAlly shows it only once.
2. On the AsensoPro website, open **Taxes**. Plans without Taxes have it under Integrations.
3. Paste the key under **Send sales to CPAlly**.
4. Pick the first day to send. The default is today.
5. Press **Connect CPAlly**.

AsensoPro checks the key with CPAlly before saving it. The check records nothing in CPAlly. The key is stored encrypted and is never shown again; you see only its last 4 characters.

## What is sent

| In AsensoPro | In CPAlly |
|---|---|
| A sale | A sale (`POST /v1/sales`) with each item, quantity, price and discount. Your receipt number is its reference. |
| Items | Linked to a CPAlly product by its code: your SKU, else the barcode, else a code AsensoPro makes. Services go as service lines. |
| VAT-registered business | Prices are sent VAT-inclusive, as charged. |
| Senior / PWD, VAT-exempt items | "VAT Exempt" lines. An order shared with a senior is split into an exempt part and a vatable part. |
| Fully on palista (utang) | Payment method Credit. Everything else is Cash. |
| A void | The CPAlly sale is voided. |
| A refund | A credit memo against the CPAlly sale, for the items returned. |

Expenses are not sent: CPAlly's API takes sales only. Record bills and expenses in CPAlly itself.

## Verified or not

By default, sales arrive **unverified**: they stay out of BIR returns until someone ticks Verified in CPAlly. Turn on **Save as Verified** if you trust the POS numbers as they are, and sales will count for BIR right away. You can change this at any time, and the change applies to sales sent from then on.

## When something goes wrong

- **CPAlly busy or down:** AsensoPro tries again by itself, waiting a little longer each time. Nothing is sent twice.
- **CPAlly refused a sale** (for example, a product is inactive in CPAlly): the sale shows under **Needs a look** with CPAlly's reason. Fix it in CPAlly, then press **Try again**.
- **The key stopped working** (revoked, expired, missing access, or the CPAlly plan is used up): sending stops and Taxes says what to do. Sales wait and go once the key works. Use **Use a new key** to replace it.

Reports, Download data, X/Z readings and Expenses each show one line: how many sales were sent today, how many are waiting, and how many need a look.

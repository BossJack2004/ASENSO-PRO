# Weighing scale, palista on the app, and packs

## Weighing scale

Items sold by **kg, g, lb** (set the product's unit) can take their weight straight from a digital scale.

| Where | How the scale connects |
|---|---|
| App on Windows, macOS, Linux | USB, or RS-232 with a USB-serial cable |
| App on Android | USB with a USB-OTG cable (allow USB access when Android asks) |
| Web POS in Chrome or Edge on a computer | USB or USB-serial, through the browser's serial access |
| iPhone, iPad, Safari, Firefox | Not possible; type the weight or the peso amount |

Setup on the app: **Settings, Scale**. Pick the port, the speed (most scales use 9600; check the manual), tap **Test** and put something on the scale. Save. On the web, the first **Read from scale** asks which port to use; the browser remembers it.

Selling: tap a weighed item. The weight follows the scale live, with **Scale steady** or **Scale moving…**. **Add to order** waits until the scale is steady. Selling **By peso amount** still works with the scale connected.

Supported line formats include `ST,GS,+  0.250kg` (CAS, A&D and most generic retail scales), `+0001.250 kg`, `W: 1.234 kg`, `250 g` and `0.55 lb`. A scale that sends something else can be added by extending `parseScaleLine` in `packages/core/src/scale.ts` and `apps/pos/lib/core/scale.dart`.

Bluetooth scales are not supported yet.

## Palista on the app

**Palista** now appears in the app menu for the owner and anyone with customer rights. It lists who owes, how many days, and who is overdue or over their limit. Tap a suki to record a payment (cash, GCash, Maya, bank transfer), set the credit limit and days to pay, send a reminder through SMS or Viber, and see the history of utang and bayad.

Utang sales still work offline on the Sell screen. This list needs the internet, so every device sees the same balances.

## Packs (sack, tray, case, bale)

A pack is a bigger unit of a product that keeps stock: 1 sack = 50 kg of rice, 1 tray = 30 eggs, 1 case = 24 bottles, 1 bale = 120 pieces.

- **Web:** open the product (it must keep stock), then **Packs**: pack name, how many base units, pack price, optional barcode. **Add pack** makes a product for the pack.
- **App:** make a product for the pack, turn off Track stock, and in Recipe add the base product with the number of units.

Then:

- **Selling a pack** takes the base units out of stock (offline too). The receipt shows the pack at its own price.
- **Receiving packs** (Receive on the app, stock in on the web, purchase orders) adds base units: receiving 3 sacks adds 150 kg.
- Stock and reports stay in the base unit.

API: `GET /api/v1/products/:id/packs` lists packs of a product, `POST /api/v1/products/:id/packs` adds one (`unit`, `factor`, `price`, `barcode`). Stock movements and purchase receipts convert packs to base units on the server as well.

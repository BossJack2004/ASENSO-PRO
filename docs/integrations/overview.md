# Delivery integrations

GrabFood and foodpanda orders arrive in the same order inbox, use the same products and stock, and show up in the same reports as in-store sales. Each platform has its own connector behind one interface, so the core POS does not change when a platform is activated.

## Current state

| | Mock | Sandbox | Production |
|---|---|---|---|
| Order inbox, status changes, stock rules, reports | Works | Needs connector | Needs connector |
| GrabFood connector | uses mock connector | Not implemented | Refused |
| foodpanda connector | uses mock connector | Not implemented | Refused |

The GrabFood and foodpanda connectors throw `ConnectorNotActivatedError` for every platform call, and `productionReady` is `false`. Connecting in production mode returns 403. This is intentional: neither platform's API contract has been issued to Precodes, and guessing endpoint names or status values would send wrong data to a live merchant account.

## Pieces

| File | Role |
|---|---|
| `integrations/types.ts` | `Connector` interface, normalized order and event shapes |
| `integrations/connectors.ts` | `mockConnector`, `grabfoodConnector`, `foodpandaConnector` |
| `integrations/service.ts` | Webhook intake, order creation, status changes, stock, outbound job runner, webhook retry |
| `routes/integrations.ts` | Owner endpoints: connect, map stores and products, inbox, status, logs, retry, test orders |

## Order flow (PRD 14.7)

1. Platform posts to `/api/v1/integrations/webhooks/:platform/:environment`.
2. Connector verifies the signature. Failure: stored as `rejected`, answered 401.
3. Connector parses the body into a `NormalizedEvent`.
4. Event stored in `integration_webhooks`. A repeat `event_id` stops here and returns `duplicate`.
5. External store ID is looked up and mapped to a business branch.
6. `order_created`: one `external_orders` row (unique per platform order ID), items with internal product IDs where mapped, a branch notification, and an inbox entry. Unmapped items are logged.
7. `order_status`: `shouldApplyStatus` ignores repeated or out-of-order statuses (a late "preparing" after "ready" is recorded but not applied). Terminal statuses are final.
8. Stock moves per the integration's deduction stage (`on_accept` or `on_complete`). Cancelling after deduction restores stock. Ledger dedupe keys (`ext-deduct:<order>:<n>`, `ext-restore:<order>:<n>`) make each move happen once.
9. Merchant actions in the inbox (accept, reject with reason, preparing, ready, dispatched, completed) queue an outbound `push_status` job.
10. If processing fails after the event is stored, the webhook is marked `failed` and the cron job retries it, up to 8 attempts, then `dead_letter`.

Mock-mode orders never move real stock and are excluded from the delivery financial report.

## Money

`external_orders` keeps gross order value, platform-funded discount, merchant-funded discount, customer payment, commission, platform charges, estimated settlement and actual settlement as separate columns. The delivery report shows all of them and counts orders still waiting for an actual settlement. Gross is never presented as what the merchant received.

## Offline

Receiving delivery orders needs the cloud. When a POS app loses internet it must keep local sales going, keep orders already received on the device, queue merchant status changes as sync operations, and show a banner telling staff to use the platform's merchant app until the connection is back. The POS apps are not built yet; this is the requirement they will meet.

## Trying it in mock mode

```bash
# connect, map a store and a product, then send a test order
POST /api/v1/integrations              { "platform": "grabfood", "environment": "mock", "credentials": { "apiKey": "test" } }
POST /api/v1/integrations/:id/stores   { "externalStoreId": "GF-STORE-1", "branchId": "…" }
PUT  /api/v1/integrations/:id/products { "mappings": [{ "externalProductId": "GF-COFFEE", "name": "Iced Coffee", "productId": "…" }] }
POST /api/v1/integrations/:id/test-order { "items": [{ "externalProductId": "GF-COFFEE", "name": "Iced Coffee", "quantity": 2, "unitPrice": 13900 }] }
GET  /api/v1/integrations/orders
```

To send a mock webhook by hand, sign the raw body with `MOCK_WEBHOOK_SECRET`:

```bash
BODY='{"eventId":"evt-1","kind":"order_status","externalStoreId":"GF-STORE-1","externalOrderId":"MOCK-123","status":"ready_for_pickup","occurredAt":"2026-11-11T05:00:00Z"}'
SIG=$(printf '%s' "$BODY" | openssl dgst -sha256 -hmac "$MOCK_WEBHOOK_SECRET" | cut -d' ' -f2)
curl -X POST http://localhost:8787/api/v1/integrations/webhooks/grabfood/mock -H "x-precodes-signature: $SIG" -d "$BODY"
```

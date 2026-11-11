# GrabFood activation checklist

Connector: `grabfoodConnector` in `apps/api/src/integrations/connectors.ts`. Today every method throws `ConnectorNotActivatedError` and `productionReady` is `false`.

## Before writing code

1. Apply for GrabFood partner/POS integration access for Precodes IT Solutions.
2. Receive the current API documentation, sandbox credentials and a test merchant store.
3. Record in this file, from the official documents (not from memory or third-party blogs):
   - Authentication flow (token endpoint, scopes, expiry, refresh)
   - Webhook signature scheme and the header it arrives in
   - Webhook event types and their payload shapes
   - Order status values and which transitions the merchant can trigger
   - Menu sync and item availability endpoints, if granted
   - Rate limits and retry expectations
   - Settlement or payout data, if provided

## Code to write

| Method | Fill in |
|---|---|
| `verifyWebhook` | The official signature check. Use `timingSafeEqual`. |
| `parseWebhook` | Map each event to `NormalizedEvent`. Use the platform's event ID as `eventId`. Convert amounts to centavos. |
| `toPlatformStatus` | Table from internal status to GrabFood status. Return `undefined` for statuses GrabFood has no equivalent for. |
| `pushStatus` | Call the order state endpoint with decrypted credentials from `ctx.credentials`. Throw a normal `Error` for retryable failures (timeouts, 5xx, 429). |
| `pushAvailability` | Item availability endpoint, if granted. |

Set `productionReady = true` only after the sandbox checks below pass.

## Sandbox checks (PRD 33.4)

- [ ] Test order arrives in the inbox with correct items, modifiers and amounts
- [ ] Same webhook delivered twice creates one order
- [ ] Webhook with a bad signature is rejected
- [ ] Each merchant action reaches GrabFood and GrabFood shows the right status
- [ ] Cancellation from GrabFood restores stock when stock was deducted
- [ ] Unmapped product is logged and does not move stock
- [ ] Rate-limit response is retried with backoff
- [ ] Credentials do not appear in `integration_logs`, `integration_webhooks.headers` or responses
- [ ] Disconnect revokes credentials; reconnect works

## Production

1. Platform approval for the merchant.
2. Set `GRABFOOD_WEBHOOK_SECRET` (or whatever the scheme needs) with `wrangler secret put`.
3. Register the webhook URL: `https://<api-host>/api/v1/integrations/webhooks/grabfood/production`.
4. Owner connects in production mode and maps stores and products.
5. Watch `/provider/monitoring/integrations` for the first week.

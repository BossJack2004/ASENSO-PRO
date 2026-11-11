# Licensing and subscriptions

## Plans

Seeded in `0002_seed.sql`. Prices are placeholders for Precodes to set.

| Code | Period | Price | Branches | Terminals | Users | Features |
|---|---|---|---|---|---|---|
| trial | 14 days | ₱0 | 1 | 1 | 3 | pos, inventory, reports.basic |
| starter | monthly | ₱499 | 1 | 1 | 3 | + backup.local |
| growth | monthly | ₱1,499 | 3 | 6 | 20 | + reports.advanced, multi_terminal, multi_branch, purchasing, backup.cloud, integrations |
| business_yearly | yearly | ₱49,990 | 10 | 30 | 100 | all (`*`) |

Each plan also sets `renewal_grace_days` (default 7) and `offline_grace_days` (default 7). Provider staff add plans with `POST /api/v1/provider/plans`, including custom enterprise plans.

## License keys

Format `PCPOS-XXXX-XXXX-XXXX-XXXX`, drawn from an alphabet without 0, O, 1 or I so keys read aloud over the phone do not get mistyped.

Lifecycle:

```
unused ──register──► active ──suspend──► suspended ──reactivate──► active
                       │                                             
                       ├──(expires_at passes, cron)──► expired ──extend──► active
                       └──revoke──► cancelled
```

A key copies the plan's limits when generated. `set_limits` overrides them for one customer without creating a new plan. Every action writes an audit row with the before and after state.

## Enforcement

| Limit | Checked at |
|---|---|
| Branches | `POST /branches` |
| Terminals | `POST /devices` |
| Users | `POST /users` |
| Features | Device reads `features` from its token and hides what the plan lacks. The API does not check features yet; that is on the roadmap. |
| Expiry and suspension | Device: `evaluateLicense`. Server: `recordSale` checks the sale's own timestamp. |

## Offline authorization

On registration and on every heartbeat the API signs a token with its Ed25519 private key:

```json
{
  "v": 1, "licenseId": "…", "tenantId": "…", "deviceId": "…",
  "planCode": "starter", "features": ["pos","inventory"],
  "maxBranches": 1, "maxTerminals": 1, "maxUsers": 3,
  "status": "active", "issuedAt": "…", "expiresAt": "…",
  "offlineGraceDays": 7, "renewalGraceDays": 7
}
```

The device verifies it with the public key compiled into the app. It cannot forge or extend one. `evaluateLicense(token, now, lastServerContact)`:

| Condition | Mode |
|---|---|
| Valid, not expired, contacted server within half the offline grace | full |
| Offline for more than half the grace, or subscription expired but within renewal grace | grace (sell, show a banner) |
| Offline past the grace, renewal grace ended, or status suspended/cancelled/unused | restricted |

Restricted mode blocks new sales only. The device keeps every record, can show history and reports, can back up, and keeps syncing pending transactions. A license problem never deletes data.

## Device clocks

A device could set its clock back to stay in "full" mode. Two things limit that: the server rejects sales whose `localCreatedAt` is after the license stopped allowing sales, and `serverTime` from each heartbeat lets the app detect a clock that has moved backwards (the app should refuse to sell if `now` is earlier than the last server time it saw).

## Sign-up, trial and activation

1. The website (asensopro.com) links to **Start free trial** and **Log in** on app.asensopro.com.
2. Sign-up asks four things in order: who you are (owner or staff), the type of business, business details including whether the business has its own website, and the owner's login. Staff are told to ask the owner for a login, because staff accounts are created in Staff.
3. The account starts on the `trial` plan for 14 days. Migration 0006 sets the trial's renewal grace to 0, so selling stops on day 14.
4. Every business page shows the days left. After the trial, a red banner says selling is paused. Records and reports stay readable.
5. The owner enters a key in Subscription (`POST /api/v1/licenses/activate`). The key must be `unused`. The old license and subscription are marked expired and the new ones become active in one batch.
6. After login, cashiers go straight to the sell screen. Owners and managers see the overview with a setup checklist that depends on the business type (tables for restaurants, rooms for hotels, appointments for salons, batches for pharmacies).

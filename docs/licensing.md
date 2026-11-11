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

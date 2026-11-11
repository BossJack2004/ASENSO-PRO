# Staying inside the Cloudflare free plan

AsensoPro runs on Cloudflare Workers, D1 and R2. The Workers Free plan has daily limits that reset at 00:00 UTC (08:00 Manila). Since 1 September 2026, D1 queries fail for the rest of the day once an account passes the row read or row write limit, so the limits matter for real customers, not only for billing.

| Limit (Workers Free) | Amount | What uses it in AsensoPro |
|---|---|---|
| Worker requests | 100,000 a day, shared by every Worker in the account | Tablet sync, dashboard API calls, Next.js page requests, webhooks |
| CPU time | 10 ms per request | Password hashing at login is the heaviest step |
| D1 rows read | 5,000,000 a day | Every query; indexed lookups read few rows |
| D1 rows written | 100,000 a day | Sales, stock movements, sessions, rate-limit counters, email log |
| D1 storage | 5 GB total | All businesses together |
| R2 | 10 GB storage, 1 million writes and 10 million reads a month | Product photos and backups |

## What the code does to save requests and rows

| Area | Before | Now |
|---|---|---|
| Tablet sync | Push, pull, image upload and heartbeat every 60 s: up to 4 requests a minute per tablet | One pull every 45 s while the counter was used in the last 10 minutes or a kitchen screen is open, every 4 minutes when quiet. Push only when there are unsent sales. A sale syncs right away. License heartbeat every 30 minutes. |
| Tablet kitchen screen | Read the local database every 10 s | Reads the local database every 5 s (no network) and keeps sync at its busy rate |
| Web kitchen screen | Every 5 s (17,280 requests a day per open screen) | Every 15 s, and nothing while the browser tab is hidden |
| Web tables and delivery orders | Every 15 s and 20 s | Every 30 s, and nothing while the tab is hidden |
| Request sign-in check | 5 to 7 separate D1 queries per request | One D1 batch (one round trip). Same rows, less latency and CPU. |
| Platform settings (API keys) | n/a | Read from D1 once a minute per Worker instance, then kept in memory |
| Login page Google check | n/a | Cached for 5 minutes at the edge and in Next.js |
| Google sign-in state and sign-up hand-off | n/a | Signed tokens, no table, no writes |
| Trial reminder emails | n/a | Once a day at 09:00 Manila, not in the 5-minute cron |
| Product photos | n/a | Served with `cache-control: immutable` for a year, so a browser downloads each photo once |

## Rough daily budget

These are estimates for planning, not measurements. Check the real numbers in the Cloudflare dashboard under Workers & Pages, Metrics, and D1, Metrics, after the first week live.

| Who | Requests a day |
|---|---|
| One tablet, 12-hour day, 150 sales | about 1,200 |
| Owner checking the dashboard a few times | about 200 |
| Web kitchen screen open 12 hours | about 2,900 |
| Tablet kitchen screen | 0 extra (it reads the local database) |

With one tablet and an owner who checks the dashboard, the free plan fits roughly 60 to 70 businesses. Restaurants that keep a web kitchen screen open use about three times as much, so prefer the tablet's Orders screen for kitchens.

## When to move to Workers Paid

Workers Paid costs USD 5 a month and includes 10 million requests a month, 25 billion D1 rows read and 50 million rows written. Move when either of these is true:

- Worker requests pass 70,000 a day for a week.
- D1 rows read pass 3.5 million or rows written pass 70,000 a day.

## Deployment choices that save requests (Phase 4)

- Host the website (`apps/site`) on Cloudflare Pages or Workers static assets. Static files do not count as Worker requests.
- The Next.js app forwards API calls through `/api/proxy`. Without care, each call counts twice: once for the Next.js Worker and once for the API Worker. Connect the two with a Worker service binding so the second hop is a subrequest instead of a new request.
- Keep `_next/static` files on static assets with long cache headers.
- Watch CPU time for `/api/v1/auth/login`. PBKDF2 at 100,000 iterations is the slowest step. If Cloudflare reports CPU-limit errors on the free plan, Workers Paid raises the limit to 30 seconds.

# Deployment

The API runs on Cloudflare Workers with D1 for data and R2 for backups. These steps set up one environment; repeat with different names for staging and production.

## Prerequisites

- Cloudflare account with Workers Paid (D1 and cron triggers at production volume need it)
- Node.js 22.5+
- `npm install` at the repo root

## 1. Create resources

```bash
cd apps/api
npx wrangler login
npx wrangler d1 create precodes-pos            # copy database_id into wrangler.toml
npx wrangler r2 bucket create precodes-pos-backups
npx wrangler r2 bucket create precodes-pos-media     # product photos
```

## 2. Secrets

```bash
npx tsx ../../scripts/gen-keys.ts > /tmp/precodes-secrets.env
# for each line NAME=value:
npx wrangler secret put JWT_SECRET
npx wrangler secret put LICENSE_PRIVATE_JWK
npx wrangler secret put LICENSE_PUBLIC_JWK
npx wrangler secret put CREDENTIALS_KEY
npx wrangler secret put MOCK_WEBHOOK_SECRET
shred -u /tmp/precodes-secrets.env
```

Keep `LICENSE_PUBLIC_JWK`: the POS apps need it at build time to verify license tokens offline. Store the private JWK and `CREDENTIALS_KEY` in the company password manager as well. Losing `CREDENTIALS_KEY` means every delivery platform credential must be re-entered; losing the license private key means every device needs a new token after the key is replaced.

## 3. Database

```bash
npm run db:migrate:remote
```

## 4. Deploy

```bash
# in wrangler.toml set ALLOWED_ORIGINS to the dashboard URL(s)
npm run deploy
curl https://<worker-host>/api/v1/health
```

## 5. First provider admin

```bash
npx wrangler secret put ALLOW_PROVIDER_BOOTSTRAP     # value: 1
curl -X POST https://<worker-host>/api/v1/auth/provider-bootstrap \
  -H 'content-type: application/json' \
  -d '{"email":"admin@asensopro.online","fullName":"…","password":"at least 12 characters"}'
npx wrangler secret delete ALLOW_PROVIDER_BOOTSTRAP
```

Sign in, enable 2FA (`/auth/2fa/setup`, then `/auth/2fa/enable`), and sign in again with the code. Provider routes stay locked until 2FA is on.

## 6. Custom domain

`asensopro.online` is a Cloudflare zone (nameservers moved from Hostinger). One domain serves everything through the Pages project `asensopro` and its `_worker.js`:

| Path on asensopro.online | Served by |
|---|---|
| `/`, `/for/*`, `/fil/*`, `/assets/*`, `/releases/*`, `sitemap.xml`, `robots.txt`, `llms.txt` | Static website (apps/site) |
| `/api/v1/*` | API Worker `asensopro-api` (service binding) |
| everything else (`/login`, `/register`, `/<business>/login`, `/m/`, `/k/`, `/t/`, the dashboards) | Web app Worker `asensopro-app` (service binding) |

Set up once in the Cloudflare dashboard: Workers & Pages → `asensopro` → Custom domains → add `asensopro.online` and `www.asensopro.online`. Cloudflare creates the DNS records and certificates when the zone is active.

`WEB_URL` and `API_URL` in `apps/api/wrangler.toml` are `https://asensopro.online`, so emails, QR codes, claim stubs, menu links and staff login links use it. `asensopro.pages.dev` keeps working: devices installed before 0.4.1 saved that address and keep syncing through it.

If Google sign-in or Brevo email are turned on later, add `https://asensopro.online/api/auth/google/callback` to the Google OAuth client, and verify `asensopro.online` as a Brevo sender domain.

## Cron

`wrangler.toml` runs the scheduled handler every 5 minutes. It:

- runs due outbound integration jobs (status pushes) with backoff
- retries webhooks stored as `failed`
- marks licenses and subscriptions past their end date as expired
- deletes old rate-limit counters and sessions expired over 7 days ago

## Backups of D1 itself

D1 Time Travel restores the database to any minute in the last 30 days (Workers Paid). For longer retention, export daily:

```bash
npx wrangler d1 export precodes-pos --remote --output=precodes-$(date +%F).sql
```

and copy the file to R2 or offline storage. Test a restore into a scratch database every month; PRD section 22 asks for regular recovery tests.

## Updating

1. Add a migration file for schema changes.
2. `npm test` must pass.
3. `npm run db:migrate:remote`, then `npm run deploy`.
4. Migrations must be backward compatible with the previous app release, because devices update over days, not at once.


## Automatic deploys

Every push to `main` runs `.github/workflows/deploy.yml`: the core, API and web tests and type checks, then (only if they pass) `d1 migrations apply --remote`, the API, the web app and the website. The Flutter app is not built there; app releases are still built and uploaded from the build PC (docs/pos-app.md, Releases).

On the development PC, `git config core.hooksPath scripts/git-hooks` turns on a post-commit hook that pushes each commit on `main` straight away, so committing is enough to deploy. Skip it once with `AP_NO_PUSH=1 git commit ...`; turn it off with `git config --unset core.hooksPath`.

The workflow needs one repository secret, `CLOUDFLARE_API_TOKEN`:

1. Cloudflare dashboard → My Profile → API Tokens → Create Token → "Edit Cloudflare Workers" template.
2. Make sure the token also has Account → D1 → Edit and Account → Cloudflare Pages → Edit, limited to this account.
3. GitHub → the repository → Settings → Secrets and variables → Actions → New repository secret, named `CLOUDFLARE_API_TOKEN`.

Until the secret exists the tests still run and the deploy job only prints a warning.

The website deploy needs the installer files, which are not in git. `scripts/fetch-live-releases.mjs` downloads the ones `apps/site/releases/manifest.json` lists from the live site and checks their SHA-256. If a new release was staged but not uploaded yet, the website is left as it is and the run says so; upload that release from the build PC first.

## Current Cloudflare setup (November 2026)

| Piece | Cloudflare name | Notes |
|---|---|---|
| API | Worker `asensopro-api` | D1 `asensopro-db`. R2 off; photos and backups go to D1 until `BACKUPS` and `MEDIA` are uncommented in `apps/api/wrangler.toml` |
| Web app | Worker `asensopro-app` | Built with OpenNext (`apps/web/open-next.config.ts`). Reaches the API through the `API` service binding |
| Website | Pages `asensopro` | `apps/site/_worker.js` routes: `/assets/*` and `/` for visitors without a session go to the static site, `/api/v1/*` to the API, the rest to the app |

Secrets for `asensopro-api`, set with `wrangler secret put`: `JWT_SECRET`, `LICENSE_PRIVATE_JWK`, `LICENSE_PUBLIC_JWK`, `CREDENTIALS_KEY`, `MOCK_WEBHOOK_SECRET`, `GRABFOOD_WEBHOOK_SECRET`, `FOODPANDA_WEBHOOK_SECRET`. Google, Brevo and HitPay keys go in the provider console.

The live address is `https://asensopro.online` (`WEB_URL`, `API_URL`, `ALLOWED_ORIGINS` in `apps/api/wrangler.toml`). A `app.web_url` platform setting, if saved in the provider console, overrides it.

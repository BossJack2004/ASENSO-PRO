# Web dashboards (Next.js)

`apps/web` holds the Business Owner dashboard, the Branch Manager dashboard, the Precodes Provider dashboard, and a web POS. They are one Next.js app. What each person sees depends on their permissions, which the API checks on every request.

> Build status: written without network access to install Next.js or React, so `next build` and `tsc` have not run. Every file parses (esbuild syntax check) and every API call in the app matches an existing API route (checked by script). Expect some type fixes on the first `npm run typecheck`.

## Running it

```bash
npm install                      # at the repo root
cp apps/web/.env.example apps/web/.env.local   # set API_URL
cd apps/api && npm run dev       # API on :8787
cd apps/web && npm run dev       # dashboards on :3000
```

The API's `ALLOWED_ORIGINS` does not need the dashboard origin: the browser never calls the API directly (see Security).

## Security model

- Sign-in goes to `app/api/auth/login`, a Next.js route on the server. It calls the API and stores the access and refresh tokens in **httpOnly cookies**. Browser JavaScript never sees a token.
- Every page calls `/api/proxy/<path>`, which forwards to `<API_URL>/api/v1/<path>` with the bearer token. On a 401 it refreshes once (refresh tokens are single-use, so the new pair is saved before retrying). The proxy only reaches `/api/v1` on the configured API host.
- `middleware.ts` sends visitors without a session cookie to `/login`. It is a convenience. Real access control is the API's permission check.
- Menu items are hidden when the user lacks the permission, but hiding is cosmetic; the API refuses the request either way.
- Responses carry `X-Frame-Options: DENY`, `nosniff`, and `Referrer-Policy: same-origin`.

## Who sees what

| Area | Business Owner | Branch Manager | Cashier (web) | Precodes staff |
|---|---|---|---|---|
| Overview | all branches, profit | own branches | n/a | n/a |
| Web POS | yes | yes | yes | n/a |
| Sales, refunds, voids | all | own branches | own sales | n/a |
| Delivery order inbox | yes | own branches | n/a | n/a |
| Products, inventory, purchasing | yes | inventory + stock moves | n/a | n/a |
| Reports | all, including financial and delivery | branch reports | n/a | n/a |
| X/Z readings | yes | yes | X only | n/a |
| Staff & roles | yes, custom roles | cashiers in own branches | n/a | n/a |
| Branches, terminals, integrations, subscription, settings, audit | yes | n/a | n/a | n/a |
| Businesses, licenses, plans, devices, monitoring, support, staff, app versions | n/a | n/a | n/a | by provider permission, 2FA required |

A branch picker in the top bar scopes every page. Users assigned to one branch are fixed to it.

## Pages

Business (`app/(business)`):

| Route | Purpose | API |
|---|---|---|
| `/` | Greeting with the owner's first name and an Open the sell screen button; trial banner; setup checklist for the business type until every step is done; today's sales, net, estimated profit, plan; 7-day chart; branch comparison; new delivery orders; shifts waiting for approval. Cashiers are sent to `/pos` instead. | onboarding, businesses, reports, licenses, integrations/orders, shifts |
| `/pos` | Web POS: product grid with photos, size and add-on picker, search/scan, SC/PWD with group share, split payments, change. Registers the browser as a terminal once. | devices, pos/doc-number, sales |
| `/sales`, `/sales/[id]` | Sales by Manila date; detail with items, totals, VAT split, payments (manual vs confirmed), discounts; refund and void | sales |
| `/orders` | Unified GrabFood/foodpanda inbox, refreshes every 20 s; accept, reject with reason, preparing, ready, dispatched, completed; test orders labelled | integrations/orders |
| `/shifts` | Closed shifts with over/short; movement detail; approve | shifts |
| `/customers` | Customers, SC/PWD IDs, purchase history | customers |
| `/products` | Products with photos, cost, price, GrabFood/foodpanda prices, SKU, barcode, unit, low-stock level, VAT-exempt, ingredient flag; sizes and add-ons editor with presets; import from Excel/CSV with preview and per-row errors; categories; archive; edit conflicts reported | products, categories, images, options, import |
| `/inventory` | Receive delivery by scanning; on hand, availability, value at cost; stock in/out/damaged/expired/correction; physical count; transfers out and receiving; per-product history; 30-day CSV | inventory |
| `/purchases` | Suppliers, purchase orders, partial receiving with supplier DR/invoice number | suppliers, purchases |
| `/reports` | Date range, channel and grouping filters; gross, discounts, SC/PWD, refunds, net, VAT, COGS, gross and estimated profit; by product, payment method, cashier, delivery platform; CSV for each | reports |
| `/readings` | X and Z readings per terminal, history with Z counter and grand total, journal integrity check | readings, journal |
| `/expenses` | Add, edit, void (all audited) | expenses |
| `/staff` | Staff with role, branches, terminal PIN; Access and enable/disable per person; custom roles with a permission editor (owner-only permissions locked for others) | users, roles |
| `/staff/[id]/access` | Drag-and-drop access board: Can use and Cannot use columns of feature cards, quick-start sets, save bar. See [guides/staff-access.md](guides/staff-access.md) | users/:id/access |
| `/branches` | Branches with plan limits; terminals with last seen, version, revoke | branches, devices, licenses |
| `/integrations` | Connect GrabFood/foodpanda (mock, sandbox, production), deduction timing, auto-accept, store and menu mapping, unmapped counts, test orders, jobs with retry, logs, disconnect | integrations |
| `/subscription` | Trial or plan status, days left, end date; plan cards with Pay and activate (HitPay); license key entry; payment history; usage. After returning from HitPay the page checks the payment every 3 seconds, up to 8 times. | onboarding, licenses, billing |
| `/settings` | Business and receipt details, website, VAT and SC/PWD settings, deployment mode, industry modules | businesses |
| `/audit` | Audit log with before/after | audit-logs |
| `/downloads` | Latest versions, guides, release notes | app/versions |
| `/support` | Tickets; time-limited diagnostics access for Precodes | support |
| `/account` | Two-factor setup | auth/2fa |

Provider (`app/provider`):

- **Overview** (`/provider`): paying businesses, businesses on trial, monthly recurring revenue, sign-ups in 7 and 30 days; trials that end in the next 7 days or ended in the last 7, with owner contact details and an Extend 7 days button; latest sign-ups with their website; businesses by type; system health (failed webhooks, failed integration jobs, sync errors in 24 hours, open tickets). No sales or customer figures appear here.
- **Businesses** (`/provider/businesses`): filters for All, Paying, On trial, Trial or plan ended, Suspended, plus search. Clicking a row opens contact details, address, website, license and size, with Extend 7 or 30 days and Suspend or Reactivate (reason required).

- **Business Builder** (`/provider/businesses/[tenantId]/builder`): drag-and-drop features, tablet tab order, white label and templates. See [guides/business-builder.md](guides/business-builder.md).
- **Settings & API keys** (`/provider/settings`): addresses, Google sign-in, Brevo and HitPay cards with setup steps, copy buttons for the redirect and webhook URLs, a test email button, and the last 100 emails. See [guides/platform-setup.md](guides/platform-setup.md).
- **Payments** (`/provider/payments`): online plan payments with totals for the month.

Other provider pages: licenses (generate, suspend, reactivate, extend, change plan, set limits, revoke), plans, devices (revoke/reauthorize), integrations and sync monitoring, support tickets (diagnostics only during a granted window), staff and app versions, provider audit log.

Public: `/login` (Continue with Google when set up, email and password, show-password toggle, authenticator code when needed, Forgot password link), `/register` (four-step sign-up, or Google sign-up with name and email filled in), `/forgot` and `/reset` (password reset by email). All four share `components/auth-frame.tsx`: a navy brand panel with a sales line that draws once on load, and a header strip on phones.

## Look and feel

The app uses the colors from the AsensoPro logo, set in `app/globals.css`. See [brand.md](brand.md) for the full palette and logo files.

| Token | Value | Use |
|---|---|---|
| `navy` | #02205F | Sidebar, headings, primary buttons, chart bars. Tailwind `emerald-800` and `emerald-900` are remapped to navy. |
| `accent` | #FC5E00 | "Pro" in the wordmark, today's bar, progress bars, user initials. Tailwind `emerald-700` is remapped to orange. |
| Font | Bricolage Grotesque via `next/font/google` | All text |

### Phones first

Every page is built for a phone screen first, then widens for tablets and desktops.

| Part | On phones (under 768 px) | From 768 px up |
|---|---|---|
| Navigation | Top bar with the page name, branch and user initials. Bottom tab bar with four pages and More. More opens the full menu as a side sheet. | Fixed navy sidebar |
| Bottom tabs | The first four of Home, Sell, Sales, Tables, Bookings, Rooms, Products, Reports that the user's role can open. Providers get Home, Businesses, Licenses, Support. | Not shown |
| Tables (`Table` in `components/ui.tsx`) | Each row becomes a card: the first column is the title, the other columns are label and value pairs | Normal table |
| Dialogs (`Modal`) | Slide up from the bottom as a sheet | Centered dialog |
| Number tiles (`Stat`) | Two per row | Four per row |
| Web POS | A "View cart" bar with the item count and total stays above the tab bar and jumps to the cart. Quantity buttons are 36 px circles. | Cart sits beside the products |
| Forms | Inputs use 16 px text so iPhones do not zoom in. Buttons are at least 44 px tall. | 14 px text, 40 px buttons |

### White label

When Precodes sets a brand in the Business Builder, `components/shell.tsx` sets the CSS variables `--color-navy`, `--color-emerald-800/900` (main color) and `--color-accent`, `--color-emerald-700` (accent) on the page, and shows the business's name and logo with "Powered by AsensoPro". Tailwind 4 reads colors from these variables, so every page follows without changes.

### Loading and motion

- Lists show grey shimmering rows (`Skeleton` in `components/ui.tsx`) instead of a Loading message. Number tiles use `StatSkeleton`. The first load of the app shows a skeleton of the whole layout.
- Each page fades up once when it opens, with a short stagger between sections. Dialogs slide up from the bottom on phones and pop in on desktop. Buttons shrink slightly when pressed.
- Live screens (kitchen, tables, delivery orders) refresh with `usePolling` from `lib/api.ts`, which stops while the browser tab is hidden.
- Everything except the spinners stops for people who turn on reduced motion.

Safe-area insets keep the top bar and tab bar clear of the iPhone notch and home indicator.

The sidebar shows the logo mark, the user's name and role (Owner, Manager, Cashier or Precodes admin). The login page shows the full logo. Labels use sentence case.

## Web POS limits

The web POS needs internet. It reserves a receipt number from the server and records the sale online. If the connection drops, the cashier sees that the sale was not recorded. A retry reuses the same idempotency key and receipt number, so a sale that did reach the server is not recorded twice and numbers have no gaps. For counters with unreliable internet, use the tablet or desktop app, which works offline.

## Not in this version

- Charts beyond the 7-day bar chart; PDF export of reports (CSV only; the browser can print any page).
- Kitchen display, tables, appointments and other industry screens.
- Provider billing records and invoicing.

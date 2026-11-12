# Precodes admin console

For Precodes staff at `/provider`. Every screen needs a permission from `PROVIDER_PERMISSIONS`; the main admin has all of them. A test (`apps/api/test/platform.test.ts`, "admin console") opens every admin endpoint so a broken screen fails the build.

| Screen | What it is for |
|---|---|
| Overview | Businesses, trials ending, MRR, problems, open tickets, new demo requests |
| Businesses | Search, suspend or reactivate, extend a license. **Full details** opens one business |
| Business details | Contact, license and days left, sales in the last 30 days (totals only), sync errors, branches, staff, devices, tickets, payments, staff login link |
| Business Builder | Features, tablet tabs, white label, lock the look |
| Trials to follow up | Trials ending within 14 days or ended in the last 14, with how much each business used AsensoPro (sales, products, users, last sale), call and email links, +7 days |
| Revenue | Monthly recurring revenue, collected per month (chart and table), sign-ups, new paying and lost businesses |
| PTU and tax service | Tasks per business (Permit to Use, tax filing, BIR registration) with status, due date, reference and who handles it. The business sees the status on its Taxes page, not the internal note |
| Announcements | A message on top of every business dashboard page, for everyone or chosen businesses, with an end date. Each person can close it |
| Usage and alerts | Database size against the D1 limit, photos and backups stored in D1, row counts, busiest businesses, alerts sent to you |
| Licenses, Plans, Payments | Keys, prices, HitPay payments |
| Devices | Revoke or restore a terminal |
| Integrations & sync | Failed webhooks, integration jobs, sync errors |
| Support tickets | Read, **reply** (emailed to the business when Brevo is set up) and set the status. Diagnostics show only while the business allows it |
| Demo requests | Leads from the website form, with status (new, contacted, demo done, signed up, not interested) and a note |
| Staff & app versions | **Precodes team list** with 2FA status and last sign-in, disable or enable a person, add staff, publish app versions |
| Settings & API keys | Google, Brevo, HitPay, web address, test email |
| Audit log | Every admin action, including each business details view |

Businesses reply on their own Support page; a reply reopens a ticket that was waiting on them or resolved.

![Business details](../brand/provider-business-detail.png)

## API added in 0.22.0

| Method | Path | Permission |
|---|---|---|
| GET | /provider/businesses/:tenantId | provider.businesses.view |
| GET | /provider/staff | provider.staff.manage |
| POST | /provider/staff/:id/status `{ status }` | provider.staff.manage. Not for yourself or the main admin; disabling ends their sessions |
| POST | /provider/demo-requests/:id `{ status, note? }` | provider.businesses.manage |
| POST | /provider/support/tickets/:id/messages `{ body, status? }` | provider.support.manage. Default status after reply: waiting_customer |
| GET | /support/tickets/:id | signed-in business user, own tickets |
| POST | /support/tickets/:id/messages `{ body }` | signed-in business user |

`GET /provider/overview` adds `demo_requests_new`; `GET /provider/support/tickets/:id` adds `messages`. Migration `0015_provider_tools.sql`: `support_messages`, `demo_requests.note`, `demo_requests.updated_at`. Email template `support_reply`.

## Alerts by email and Viber (0.23.0)

You get an alert for: a demo request, a new sign-up, a new support ticket, storage above 80% (checked nightly), and PTU or tax tasks due within 3 days (nightly). Each alert is listed on Usage and alerts with how it was sent.

Set up in **Settings & API keys, Alerts to you**:

1. Type the email for alerts. Email needs Brevo.
2. Viber bots can only message someone who messaged the bot first, so a mobile number alone cannot receive alerts. Create a bot account at partners.viber.com, paste its token, and Save.
3. Press **Connect Viber**. A code like `AP-123456` appears. Open the bot in Viber on your phone and send it the code within 15 minutes. The bot replies "Connected".
4. Press **Send test to Viber**.

The mobile number field is kept for reference only. The API checks the Viber webhook signature (HMAC-SHA256 with the bot token) on every call.

## API added in 0.23.0

| Method | Path | Permission |
|---|---|---|
| GET | /provider/revenue?months | provider.licenses.manage |
| GET | /provider/trials | provider.businesses.view |
| GET, POST | /provider/announcements; POST /provider/announcements/:id/end | provider.businesses.manage |
| GET | /announcements; POST /announcements/:id/dismiss | any signed-in business user |
| GET | /provider/usage | provider.monitoring.view |
| GET, POST | /provider/compliance; PATCH /provider/compliance/:id | view / provider.businesses.manage |
| GET | /compliance | any signed-in business user, own business |
| POST | /provider/viber/connect, /provider/viber/test | provider.settings.manage |
| POST | /webhooks/viber | Viber, signed |

Migration `0016_provider_suite.sql`: `announcements`, `announcement_dismissals`, `compliance_cases`, `admin_alerts`. Settings `notify.email`, `notify.phone`, `viber.bot_token` (encrypted), `viber.receiver_id`, `viber.connect_code`. Email template `admin_alert`.

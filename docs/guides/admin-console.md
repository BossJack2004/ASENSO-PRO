# Precodes admin console

For Precodes staff at `/provider`. Every screen needs a permission from `PROVIDER_PERMISSIONS`; the main admin has all of them. A test (`apps/api/test/platform.test.ts`, "admin console") opens every admin endpoint so a broken screen fails the build.

| Screen | What it is for |
|---|---|
| Overview | Businesses, trials ending, MRR, problems, open tickets, new demo requests |
| Businesses | Search, suspend or reactivate, extend a license. **Full details** opens one business |
| Business details | Contact, license and days left, sales in the last 30 days (totals only), sync errors, branches, staff, devices, tickets, payments, staff login link |
| Business Builder | Features, tablet tabs, white label, lock the look |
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

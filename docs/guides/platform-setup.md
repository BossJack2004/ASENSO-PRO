# Setting up Google sign-in, Brevo email and HitPay payments

For Precodes staff. Everything is entered in the provider console under **Settings & API keys**, so no code change or redeploy is needed. Keys are encrypted with `CREDENTIALS_KEY` before they are stored in D1. After you save a secret, the console shows only its last four characters.

Do the **Addresses** card first. Email links, the Google redirect and the HitPay return page are built from the web app URL and API URL.

## Google sign-in

1. In Google Cloud Console, open APIs and Services, then OAuth consent screen. Set the app name to AsensoPro, add the logo, and publish it.
2. Open Credentials, then Create credentials, OAuth client ID, type Web application.
3. Add the authorized JavaScript origin and redirect URI shown on the settings card. Use the copy buttons.
4. Paste the client ID and client secret into the card and save.

Once both are saved, Continue with Google appears on the login and sign-up pages within 5 minutes.

How it behaves:

| Situation | Result |
|---|---|
| The Google email matches an existing owner, manager or cashier | Signs in and links the Google account to that user |
| The Google email is new | Opens sign-up with the name and email filled in. No password needed. |
| A Precodes staff email | Refused. Provider accounts sign in with password and authenticator code only. |
| The email is already linked to a different Google account | Refused |

## Brevo email

1. In Brevo, open Senders, Domains and dedicated IPs, add `asensopro.online`, and add the DKIM, DMARC and Brevo code records it lists to Cloudflare DNS.
2. Open SMTP and API, then API keys, and create a key.
3. Paste the key, a sender email on the verified domain (for example `hello@asensopro.online`) and a sender name.
4. Press **Send test email to me**. The result appears in **Recent emails** at the bottom of the page.

Emails AsensoPro sends:

| Email | When |
|---|---|
| Welcome | Right after a business signs up for the trial |
| Trial ends in 3 days, trial ends tomorrow | Daily at 09:00 Manila, once per business per stage |
| Trial ended | The first 09:00 run after the trial ends |
| Password reset | When someone uses Forgot password. The link works once, for 30 minutes. |
| Payment received | When HitPay confirms a plan payment |
| Plan active | When a license key is activated, by payment or by typing it |

Before Brevo is set up, these emails are logged as `skipped` and nothing else fails.

## HitPay payments

1. In the HitPay dashboard, open Settings, Payment Gateway, API Keys. Copy the API key and salt. Sandbox and live accounts have different keys.
2. Open Developers, Webhook Endpoints, New Webhook. Use the webhook URL from the settings card and subscribe to `payment_request.completed`.
3. In the console, set mode to Sandbox, paste the key and salt, and save.
4. As a test business owner, open Subscription, choose a plan, and pay with a sandbox method. The plan should show as active within a few seconds of returning.
5. When the test passes, paste the live key and salt, set mode to Live, and update the webhook in the live HitPay account.

What happens on payment:

1. The owner presses Pay and activate. The API creates a HitPay payment request for the plan price in PHP with the payment ID as `reference_number`, then sends the owner to HitPay's checkout page.
2. HitPay calls the webhook. The API checks the `Hitpay-Signature` header (HMAC-SHA256 of the raw body with the salt) and that the amount equals the plan price.
3. The API marks the payment completed, creates a license key for the plan, and activates it for the business. A repeat webhook for the same payment changes nothing.
4. The owner gets the payment received and plan active emails.

Precodes sees every online payment under **Payments** in the provider console.

The payment email is an acknowledgement, not a BIR official receipt. Issue official receipts through your own accounting system.

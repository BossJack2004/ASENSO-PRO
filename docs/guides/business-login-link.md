# Business login link and white label

Every business gets its own staff login page at `app.asensopro.com/<link-name>/login`, with its own logo, name and colors and a small "Powered by AsensoPro, by Precodes IT Solutions" line.

![Business login on a phone](../brand/business-login-phone.png)

## Who signs in where

| Person | Business link `/<link-name>/login` | Main login `/login` |
|---|---|---|
| Staff (cashiers, managers, custom roles) | Yes, their own business only | No. They see a message and a button to their business's page |
| Business owner | Yes | Yes |
| Precodes admin | No | Yes |

The API enforces this in `POST /auth/login` and in Google sign-in (`checkLoginPlace` in `apps/api/src/routes/business-link.ts`). The check runs after the password is verified, and a link of another business answers "email or password is incorrect", so it does not reveal which emails exist. Tablets and desktop apps sign in with a registered device and are not affected; staff there use their PIN.

## Link name

- Chosen at sign-up (filled in from the business name, editable) and changed later under **Settings, Staff login page**. Owner only.
- 3 to 40 lowercase letters, numbers and single hyphens. Names used by the app itself (`login`, `staff`, `provider` and others in `RESERVED_SLUGS`) are refused, and two businesses cannot share one.
- After a rename the old link keeps working and moves people to the new one (`business_slug_history`).
- Businesses made before this release got a placeholder like `shop-1a2b3c4d`. Owners should pick a proper one.

## Look

Under **Settings, Staff login page** the owner uploads a logo (resized to 256 px in the browser), sets the name staff see, and picks a main and an accent color. The page refuses main colors too light for white text. The same look applies to the dashboard and, after the next sync, the tablet. **Use AsensoPro look** clears it.

Precodes can set the look in the Business Builder and tick **Lock the look** so the owner cannot change it.

## Emails and sessions

- New staff accounts and password resets email the business link, not the main login.
- The browser remembers the last business link (`ap_biz` cookie, the link name only), so signing out or an expired session returns staff to their business's page.

## API

- `GET /api/v1/public/business/:slug`: name and look for the login page; no sign-in, 120 calls a minute per IP.
- `GET /api/v1/business/link`, `PUT /api/v1/business/link` `{ slug }`, `PUT /api/v1/business/brand` `{ brand }`.
- `POST /api/v1/auth/login` accepts `business`.
- Migration `0012_business_login_link.sql`: `businesses.slug`, `businesses.brand_locked`, `business_slug_history`.

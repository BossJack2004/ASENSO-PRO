# Plans, add-ons and features

Rules and prices are in `packages/core/src/plans.ts` (tested in `plans.test.ts`). The free trial is 14 days with every feature and Pro limits.

| Plan | Monthly | Yearly | Branches | Devices | Users | Adds |
|---|---|---|---|---|---|---|
| Libre | ₱0 | ₱0 | 1 | 1 | 1 | POS, products and stock, 30 days of history |
| Tindahan | ₱199 | ₱1,990 | 1 | 2 | 3 | Barcodes, sizes, add-ons, combos, wholesale, expenses, owner dashboard |
| Negosyo | ₱499 | ₱4,990 | 1 | 3 | 10 | Tables, kitchen, order queue, pickup, recipes, split bill, bookings, rooms, batches and expiry, staff schedules and attendance |
| Asenso | ₱999 | ₱9,990 | 3 | 10 | 30 | Payroll, taxes, price calculator, supplier orders, transfers, deliveries, own brand |
| Pro | ₱1,999 | ₱19,990 | 10 | 30 | unlimited | Everything, including GrabFood and foodpanda |
| Custom | quoted | | | | | Precodes sets limits and price |

Add-ons (monthly; yearly is ten months): 5 more users ₱79 (Tindahan, Negosyo, Asenso), 1 more device ₱99, 1 more branch with a device ₱199, Payroll ₱149 (Tindahan, Negosyo). Example: Negosyo with 15 users and 4 devices = ₱499 + ₱79 + ₱99 = ₱677.

## Changing plan any time

Subscription in the dashboard shows the five plans, add-on steppers and the price as you change them.

- **Upgrade with a paid period running:** pay only the difference for the days left; the renewal date stays.
- **Upgrade from the trial, Libre or an ended plan:** pay a full month or year; it starts now.
- **Cheaper choice:** saved and starts when the paid period ends. Nothing already paid is lost.
- **Too small for what you use** (more active users, devices or branches than the choice allows): refused with the reason; disable staff or devices first.
- **Cheaper option:** if a higher plan costs less than the plan plus add-ons, the page shows the saving and a button to use it.
- Hitting a limit (adding the 11th user on Negosyo, say) returns `plan_limit` with the add-on and its price.

## Features the owner switches

Settings, **Features**: every module and business tool with a switch. Off hides it and keeps its data. Features not in the plan show "In Asenso plan" with a link to upgrade. When the owner has staff and Payroll is off, the Staff page suggests turning it on.

The API enforces this: industry modules through `requireModule`, business tools (`payroll`, `staff_hr`, `taxes`, `expenses`, `reports_pro`) by URL in `src/plan-gate.ts` (`plan_feature` or `feature_off`). Staff's own My work pages stay open on every plan. Older plans (starter, growth, business_yearly) and the trial allow everything.

## Sign-up

Six steps: You, Business (pick a kind of business, or **I want to build my own**), Features (the picker plus tablet screens and their order), Setup questions (branches, staff, how you sell, devices, payments, what to fix first), Details, Account. Answers switch on matching features (tables for table service, payroll when there is staff, transfers for more than one branch) and are saved in `businesses.setup_answers`.

![Sign-up features](../brand/signup-features-phone.png)

## API

- `GET /public/plans`
- `GET /billing/summary`, `POST /billing/quote { plan, period, addons }`, `POST /billing/change` (same body)
- `GET /business/features`, `PUT /business/features { on: [...] }` (owner)
- `POST /auth/register` accepts `modules`, `tools`, `tabs`, `setup`
- Migration `0017_plans_and_setup.sql`

## Which plan fits which business

The plan cards on asensopro.online, in sign-up and on Subscription show a **Best for** list. The lists live in `packages/core/src/plans.ts` (`bestFor`, `highlights`), and the website cards are generated from the same data.

| Plan | Best for |
|---|---|
| Libre | New sari-sari store; market stall with one seller; home and online sellers |
| Tindahan | Sari-sari, minimart, grocery; wet market (meat, fish, gulay, rice, eggs); water refilling and LPG; laundry, repair and printing; hardware with one branch; ukay-ukay |
| Negosyo | Carinderia, cafe, restaurant, bar; fast food, kiosk, bakery; salon, barbershop, spa; gym or studio with staff; pharmacy and clinic; hotel, inn or resort (one property) |
| Asenso | Any business with 2 or 3 branches; construction supply with deliveries; grocery buying from suppliers; restaurants with payroll staff |
| Pro | Chains and franchises up to 10 branches; restaurants on GrabFood and foodpanda |

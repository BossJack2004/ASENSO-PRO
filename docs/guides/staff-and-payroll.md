# Staff, attendance and payroll

Every business on AsensoPro gets the staff system, whatever its industry. It covers schedules, time in and out, the daily time record (DTR), leave, holidays, cash advances, payroll, payslips, 13th month pay and government remittances.

![Payroll](../brand/people-payroll.png)

## Who sees what

| Person | Where | What they can do |
|---|---|---|
| Every staff member, cashiers included | **My work** on app.asensopro.com, and the **My work** tab on the tablet and desktop app | Time in and out, see their schedule for the next 7 days, see their DTR, leave balances and requests, file or cancel leave, ask for a cash advance, open released payslips |
| Managers with **Manage staff** (`people.manage`) | **People** in the dashboard, for their own branches | Make schedules and assign people to a branch and a station, fix time records, approve overtime, approve or decline leave, add holidays |
| Owners, and anyone given **Run payroll** (`payroll.manage`) | **People, Payroll** | Set salary rates and government numbers, run payroll, check the draft, release payslips, approve cash advances, see 13th month and monthly remittances |

Owners turn these on per person on the Access board (`docs/guides/staff-access.md`). Managers never see salary rates unless they also have Run payroll.

## Time in and out

- On the website, staff press **Clock in** on My work.
- On a shared tablet or desktop app, the signed-in staff member opens **My work** and presses **Time in**. The punch is saved on the device first and synced with the `attendance_punch` operation, so it works during a brownout. The device must be registered to the business.
- Late, undertime, overtime and night hours (10 PM to 6 AM) come from the schedule. Overtime is paid only after a manager approves it.

## Shared devices and the PIN

A tablet is signed in as the business, not as one person. To see schedules, leave and payslips on it, the staff member enters their PIN again. The app then calls `POST /api/v1/kiosk/me` with the PIN, and the server checks it and answers as that person through the same `/me` routes the website uses. Only these routes are reachable that way:

- `GET /api/v1/me/work`
- `POST /api/v1/me/leave` and `POST /api/v1/me/leave/:id/cancel`
- `POST /api/v1/me/cash-advance`
- `GET /api/v1/me/payslips/:id`

The route accepts device tokens only and allows 30 calls per minute per IP to slow down PIN guessing. **Lock** on the screen forgets the PIN.

## Payroll

1. Set each person's rate (daily or monthly), pay schedule and SSS, PhilHealth, Pag-IBIG and TIN under **People, Team**.
2. **Run payroll** for a cutoff. Pay is computed from the DTR, approved leave and overtime, and holidays (`packages/core/src/payroll.ts`), with SSS, PhilHealth, Pag-IBIG and withholding tax.
3. Check the draft. Delete it and run again if a time record was wrong.
4. **Release**. Staff see the payslip on My work right away. Cash advance payments are taken from that payslip.

Remittances shows the employee and employer shares per month for SSS, PhilHealth, Pag-IBIG and 1601-C. The contribution and tax tables in `payroll.ts` must be checked against the current SSS, PhilHealth, Pag-IBIG and BIR tables before going live and every January.

## Data

Migration `0010_people_payroll.sql` adds `employee_profiles`, `work_schedules`, `attendance`, `leave_types`, `leave_requests`, `holidays`, `cash_advances`, `payroll_runs` and `payslips`, plus the permissions `people.manage` (owners and branch managers) and `payroll.manage` (owners).

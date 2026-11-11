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

## Staff accounts and passwords

- **Make an account:** Staff and roles, Add staff. Type the name, email, role and branch. Leave the password blank and AsensoPro makes a temporary one, such as `Kalamansi-4821-ube`. With email set up (Brevo), the person gets an email with their name, role, branch, email and temporary password. The temporary password is also shown to the owner once, with a Copy button, so it can be handed over in person.
- **First sign-in:** anyone with a temporary password must choose their own before they can use the dashboard.
- **Reset a staff member's password:** Reset password on their row. They are signed out everywhere and get a new temporary password by email. Managers can reset cashiers in their branches but not other managers. Nobody can reset the owner.
- **Change your own password:** My account, Change password. Other devices are signed out.
- **Default access:** every account, whatever its role, can open My work (own time record, schedule, leave, cash advances and payslips). Nothing on the Access board is needed for that.

![Temporary password](../brand/staff-temp-password-phone.png)

## Payroll

1. Set each person's pay under **People, Team**: paid **per hour**, **daily** or **monthly**, the rate, **paid hours a day** (without the break), and pay schedule and SSS, PhilHealth, Pag-IBIG and TIN under **People, Team**.
   The form shows what the rate comes to per hour, per day, for one hour of overtime and for a full cutoff before deductions.
2. **Run payroll** for a cutoff. Pay is computed from the DTR, approved leave and overtime, and holidays (`packages/core/src/payroll.ts`), with SSS, PhilHealth, Pag-IBIG and withholding tax.
3. Check the draft. Delete it and run again if a time record was wrong.
   - Per-hour staff are paid for the minutes they actually worked (overtime left out), so late and undertime are already deducted. Approved overtime is added at 125%.
   - Daily and monthly staff lose late and undertime minutes at their hourly value, which is the daily rate divided by paid hours a day.
   - Paid leave and unworked regular holidays are paid as full days of paid hours.
4. **Release**. Staff see the payslip on My work right away. Cash advance payments are taken from that payslip.

Remittances shows the employee and employer shares per month for SSS, PhilHealth, Pag-IBIG and 1601-C. The contribution and tax tables in `payroll.ts` must be checked against the current SSS, PhilHealth, Pag-IBIG and BIR tables before going live and every January.

## Data

Migration `0011_hourly_pay_and_accounts.sql` adds `hourly` pay, `employee_profiles.hours_per_day` and `users.must_change_password`. Migration `0010_people_payroll.sql` adds `employee_profiles`, `work_schedules`, `attendance`, `leave_types`, `leave_requests`, `holidays`, `cash_advances`, `payroll_runs` and `payslips`, plus the permissions `people.manage` (owners and branch managers) and `payroll.manage` (owners).

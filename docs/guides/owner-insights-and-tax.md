# Owner dashboard, expenses, price calculator and taxes

For owners and anyone with **Financial reports** (`reports.financial`).

![Owner dashboard](../brand/insights-business-1360.png)

## Dashboard (Overview)

- Periods: Today, 7 days, 30 days, This month, This year. Each total is compared with the period of the same length just before.
- Totals: net sales, profit and margin, expenses (with released payroll), transactions and average sale.
- Charts: sales, expenses and profit over time (by day, or by month for a year); best sellers; busiest hours by day and hour; how customers pay; where the money goes.
- **Live:** the page asks for new numbers every 30 seconds while it is open and stops while the tab is hidden, so it stays within the Cloudflare free tier. One `GET /api/v1/insights` call is one D1 batch.

How the numbers are worked out, the same way as the financial report:

| Figure | Formula |
|---|---|
| Net sales | sales after discounts, minus refunds on those sales |
| Gross profit | net sales without VAT, minus cost of goods (product cost at the time of sale) |
| Profit | gross profit, minus expenses, minus released payroll (gross pay plus employer contributions) |
| Margin | profit over net sales without VAT |

Payroll counts only when no branch is picked, because a payroll run covers the whole business. Profit is exact only when products have a cost.

## Expense tracker

Month by month: total compared with last month, average per day, the biggest kind, input VAT. Charts by day and by kind. Quick-pick kinds when adding (Supplies, Ingredients, Rent, Electricity and others). Tick **The receipt shows VAT** to record input VAT (12/112 of the amount) with the supplier's name and TIN; the tax page uses it.

## Price calculator

Type what one item costs (several cost lines, or start from a product) and the profit wanted as margin, markup or pesos. It works back to the shelf price with 12% VAT when VAT-registered, rounds up to the peso, ₱5 or ₱10, and shows the price for in-store, e-wallet or card, and GrabFood or foodpanda with their fees. With monthly fixed costs it shows how many to sell to break even. **Use ₱X for <product>** saves the price, and the tablets get it on the next sync. The math is `priceFor` in `packages/core/src/tax.ts`.

## Taxes

Estimates by quarter from sales, expenses and payroll, for planning with a CPA or the Precodes tax team:

- **Non-VAT:** 3% percentage tax on quarterly gross sales (2551Q, due the 25th day after the quarter), and how close the year is to the ₱3M VAT threshold. On the 8% option there is no percentage tax.
- **VAT-registered:** output VAT less input VAT from expense receipts (2550Q).
- **Income tax estimate** for the year so far: graduated TRAIN rates, 8% of gross over ₱250,000, or 20% / 25% for corporations. The owner picks which applies.
- Tax withheld from salaries by month (1601-C), from released payslips.
- Coming BIR deadlines with days left.

Rates and dates are in `packages/core/src/tax.ts` with tests. They must be checked against current BIR issuances every January, and the BIR can move dates by circular.

## API

- `GET /api/v1/insights?from&to&branchId`
- `GET /api/v1/tax/overview?year`, `PUT /api/v1/tax/settings { regime }`
- `POST /api/v1/expenses` accepts `inputVat`, `supplierName`, `supplierTin`
- Migration `0013_insights_and_tax.sql`: `businesses.tax_regime`, `expenses.input_vat`, `expenses.supplier_name`, `expenses.supplier_tin`

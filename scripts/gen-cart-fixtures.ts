/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

// Regenerates packages/core/fixtures/cart-cases.json from the TypeScript cart engine.
// The Dart POS tests read the same file, so both platforms must produce these totals.
// Run after any intentional change to cart.ts: npx tsx scripts/gen-cart-fixtures.ts
import { writeFileSync } from "node:fs";
import { computeCart, DEFAULT_TAX_CONFIG, type CartInput, type TaxConfig } from "../packages/core/src/index.ts";
const L = (lineId: string, unitPrice: number, quantity: number, extra: object = {}) => ({ lineId, productId: "p" + lineId, name: "Item " + lineId, unitPrice, quantity, ...extra });
const cases: { name: string; input: CartInput; config?: TaxConfig }[] = [
  { name: "regular VAT sale", input: { lines: [L("1", 11200, 1)] } },
  { name: "senior full line", input: { lines: [L("1", 11200, 1)], scPwd: [{ type: "SC", idNumber: "SC-1", name: "A" }] } },
  { name: "senior share of a group platter", input: { lines: [L("1", 44800, 1)], scPwd: [{ type: "SC", idNumber: "SC-1", name: "A", share: 0.25 }] } },
  { name: "promo does not stack on PWD line", input: { lines: [L("1", 11200, 1), L("2", 11200, 1)], scPwd: [{ type: "PWD", idNumber: "P-1", name: "B", lineIds: ["1"] }], orderDiscount: { kind: "percent", bps: 1000 } } },
  { name: "non-VAT business", input: { lines: [L("1", 2500, 2)] }, config: { ...DEFAULT_TAX_CONFIG, vatRegistered: false } },
  { name: "weighed rice", input: { lines: [L("1", 5400, 2.5)] } },
  { name: "fixed order discount split by largest remainder", input: { lines: [L("1", 1000, 1), L("2", 1000, 1), L("3", 1000, 1)], orderDiscount: { kind: "fixed", amount: 100 } } },
  { name: "line percent and modifiers", input: { lines: [L("1", 9500, 3, { modifierTotal: 1500, discount: { kind: "percent", bps: 1500 } }), L("2", 3999, 7)] } },
  { name: "VAT-exempt item with senior", input: { lines: [L("1", 6000, 1, { vatExempt: true }), L("2", 11200, 2)], scPwd: [{ type: "SC", idNumber: "SC-9", name: "C", share: 0.5 }] } },
  { name: "odd centavos with half share", input: { lines: [L("1", 3333, 3), L("2", 17, 1)], scPwd: [{ type: "SC", idNumber: "X", name: "D", share: 0.5 }], orderDiscount: { kind: "fixed", amount: 777 } } },
];
const out = cases.map((c) => {
  const t = computeCart(c.input, c.config ?? DEFAULT_TAX_CONFIG);
  return { name: c.name, config: c.config ?? DEFAULT_TAX_CONFIG, input: c.input, expected: { total: t.total, vatableSales: t.vatableSales, vatAmount: t.vatAmount, vatExemptSales: t.vatExemptSales, scPwdDiscount: t.scPwdDiscount, scPwdVatRemoved: t.scPwdVatRemoved, orderDiscount: t.orderDiscount, lineDiscounts: t.lineDiscounts, lines: t.lines.map((l) => ({ lineId: l.lineId, net: l.net, orderDiscount: l.orderDiscount })) } };
});
writeFileSync(new URL("../packages/core/fixtures/cart-cases.json", import.meta.url), JSON.stringify(out, null, 2) + "\n");
console.log(out.map((o) => `${o.name}: ${o.expected.total}`).join("\n"));

/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { csvToRows, parseCsv, CSV_TEMPLATE } from "../lib/csv.ts";
test("CSV import reads Excel exports with BOM, quotes, peso signs and Filipino headers", () => {
const excel = '﻿Product Name,SKU,Category,SRP,Puhunan,Qty,Notes\r\n"Bear Brand 33g, sachet",BB33,Milk,"₱1,234.50",10,12,x\r\n"He said ""hi""",Q1,,5,,,\r\n,,,,,,\r\n';
const r = csvToRows(excel);
assert.equal(r.rows.length, 2);
assert.deepEqual(r.rows[0], { name: "Bear Brand 33g, sachet", sku: "BB33", category: "Milk", selling_price: 123450, cost_price: 1000, opening_stock: 12 });
assert.equal(r.rows[1].name, 'He said "hi"');
assert.deepEqual(r.unknown, ["Notes"]);
assert.equal(csvToRows(CSV_TEMPLATE).rows[2].unit, "kg");
assert.deepEqual(parseCsv('a,"b\nc",d'), [["a", "b\nc", "d"]]);
});

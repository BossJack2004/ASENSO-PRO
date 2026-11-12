/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

import test from "node:test";
import assert from "node:assert/strict";
import { parseScaleLine, gramsToUnit } from "../src/index.ts";

test("scale lines from common scales", () => {
  assert.deepEqual(parseScaleLine("ST,GS,+  0.250kg\r\n"), { grams: 250, stable: true });
  assert.deepEqual(parseScaleLine("US,GS,+  0.255kg"), { grams: 255, stable: false });
  assert.deepEqual(parseScaleLine("+0001.250 kg"), { grams: 1250, stable: true });
  assert.deepEqual(parseScaleLine("W:   1.234 kg"), { grams: 1234, stable: true });
  assert.deepEqual(parseScaleLine("  250 g"), { grams: 250, stable: true });
  assert.equal(parseScaleLine("0.5 lb")!.grams, 226.8);
  assert.equal(parseScaleLine("ST,GS,-  0.020kg")!.grams, -20);
  assert.equal(parseScaleLine("   "), null);
  assert.equal(parseScaleLine("OL"), null);
  assert.equal(gramsToUnit(250, "kg"), 0.25);
  assert.equal(gramsToUnit(250, "g"), 250);
  assert.equal(gramsToUnit(250, "pc"), null);
});

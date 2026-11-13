/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { formatCodeInput, parsePairingCode, prettyCode } from "../lib/pairing.ts";

test("reads the device code from the QR link or from typing", () => {
  assert.equal(parsePairingCode("https://asensopro.pages.dev/connect?code=ABCDEFGH"), "ABCDEFGH");
  assert.equal(parsePairingCode("http://localhost:3000/connect?x=1&code=abcd-efgh#top"), "ABCDEFGH");
  assert.equal(parsePairingCode("abcd-efgh"), "ABCDEFGH");
  assert.equal(parsePairingCode("  ABCD EFGH "), "ABCDEFGH");
});

test("ignores other QR codes and codes that cannot be real", () => {
  assert.equal(parsePairingCode("https://example.com/menu/42"), null);
  assert.equal(parsePairingCode("https://asensopro.pages.dev/t/JO-123456"), null);
  assert.equal(parsePairingCode("ABCD-EFG"), null);
  assert.equal(parsePairingCode("ABCD-EFG0"), null); // no zero in the alphabet
  assert.equal(parsePairingCode("4800016644801"), null); // a product barcode
});

test("formats the code as it is typed", () => {
  assert.equal(formatCodeInput("abcd"), "ABCD");
  assert.equal(formatCodeInput("abcde"), "ABCD-E");
  assert.equal(formatCodeInput("abcd-efgh-extra"), "ABCD-EFGH");
  assert.equal(prettyCode("ABCDEFGH"), "ABCD-EFGH");
});

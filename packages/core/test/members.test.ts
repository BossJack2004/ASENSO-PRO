/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

import test from "node:test";
import assert from "node:assert/strict";
import { membershipPeriod, membershipState, containerRefund } from "../src/index.ts";

test("memberships: periods, early renewal keeps paid days, states", () => {
  assert.deepEqual(membershipPeriod(30, "2026-11-12"), { startsOn: "2026-11-12", endsOn: "2026-12-11" });
  assert.deepEqual(membershipPeriod(30, "2026-11-12", "2026-11-20"), { startsOn: "2026-11-21", endsOn: "2026-12-20" }, "renewed early");
  assert.deepEqual(membershipPeriod(30, "2026-11-12", "2026-11-01"), { startsOn: "2026-11-12", endsOn: "2026-12-11" }, "lapsed");
  const m = { status: "active", starts_on: "2026-11-12", ends_on: "2026-12-11", visits_left: null };
  assert.equal(membershipState(m, "2026-11-12").daysLeft, 30);
  assert.equal(membershipState(m, "2026-12-11").label, "Last day today");
  assert.equal(membershipState(m, "2026-12-12").state, "expired");
  assert.equal(membershipState({ ...m, visits_left: 0 }, "2026-11-20").canCheckIn, false);
  assert.equal(membershipState({ ...m, status: "pending_payment" }, "2026-11-20").state, "pending_payment");
});

test("container deposits: refund with deduction", () => {
  assert.equal(containerRefund(25000, 2), 50000);
  assert.equal(containerRefund(25000, 1, 5000), 20000);
  assert.equal(containerRefund(25000, 1, 99999), 0);
});

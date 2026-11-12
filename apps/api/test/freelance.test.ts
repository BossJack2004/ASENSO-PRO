/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { makeEnv, client } from "./setup.ts";

const { env } = await makeEnv();
const call = client(env);

test("freelancer registration defaults to non-VAT, 8% BIR tax, freelance modules, and solo tools", async () => {
  const reg = await call("POST", "/api/v1/auth/register", {
    email: "dev@freelance.ph",
    password: "freelance-pass-1",
    ownerName: "Marco Reyes",
    businessName: "Marco Reyes Web Studio",
    contactNumber: "09171234567",
    address: "Quezon City",
    industry: "freelance_tech",
  });
  assert.equal(reg.status, 201, JSON.stringify(reg.data));
  const token = reg.data.accessToken;

  const me = await call("GET", "/api/v1/businesses/me", undefined, token);
  assert.equal(me.status, 200);
  assert.equal(me.data.industry, "freelance_tech");
  assert.equal(me.data.business_type, "other");
  assert.equal(me.data.vat_registered, 0);
  assert.equal(me.data.tax_regime, "eight_percent");
  assert.deepEqual(JSON.parse(me.data.enabled_modules), ["quotations", "job_orders", "memberships", "credit"]);
  const hiddenTools = JSON.parse(me.data.hidden_tools);
  assert.ok(hiddenTools.includes("payroll"));
  assert.ok(hiddenTools.includes("staff_hr"));

  const branches = await call("GET", "/api/v1/branches", undefined, token);
  assert.equal(branches.data[0].name, "Main Workspace");
});

test("BIR Form 2307 CWT certificates deduct from 8% income tax estimate and return regime comparison", async () => {
  const reg = await call("POST", "/api/v1/auth/register", {
    email: "consultant@freelance.ph",
    password: "freelance-pass-2",
    ownerName: "Lara Santos",
    businessName: "Lara Santos Advisory",
    contactNumber: "09181234567",
    address: "Pasig City",
    industry: "freelance_consultant",
  });
  assert.equal(reg.status, 201);
  const token = reg.data.accessToken;
  const branchId = reg.data.branchId;

  const dev = await call("POST", "/api/v1/devices", {
    branchId,
    name: "Laptop",
    platform: "web",
    hardwareFingerprint: "fp-freelance-1",
  }, token);
  assert.equal(dev.status, 201);

  const svc = await call("POST", "/api/v1/products", {
    name: "Strategy Retainer",
    selling_price: 500_000_00,
    sku: "RET-500K",
    is_service: true,
    track_stock: false,
    unit: "project",
  }, token);
  assert.equal(svc.status, 201);

  const now = new Date(Date.now() + 8 * 3_600_000);
  const year = now.getUTCFullYear();
  const todayYmd = now.toISOString().slice(0, 10);

  // Record a ₱500,000 paid invoice without needing a cash drawer shift
  // (non-VAT, 8% tax over ₱250k = 8% * 250k = ₱20,000)
  const sale = await call("POST", "/api/v1/sales", {
    idempotencyKey: "inv-0001",
    branchId,
    deviceId: dev.data.deviceId,
    docNumber: "SI-T01-00000001",
    channel: "other",
    localCreatedAt: new Date().toISOString(),
    lines: [{ lineId: "1", productId: svc.data.id, quantity: 1, unitPrice: 500_000_00 }],
    clientTotal: 500_000_00,
    payments: [{ method: "bank_transfer", amount: 500_000_00, reference: "BPI-998811" }],
  }, token);
  assert.equal(sale.status, 201, JSON.stringify(sale.data));

  // Add a Form 2307 certificate with 5% EWT withheld by corporate client = ₱25,000? Let's test ₱12,500 first
  const cwt = await call("POST", "/api/v1/tax/cwt", {
    clientName: "Acme Philippines Inc.",
    clientTin: "008-123-456-000",
    certificateDate: todayYmd,
    grossAmount: 250_000_00,
    taxWithheld: 12_500_00,
    atcCode: "WI010",
    notes: "Q retainer 5% EWT",
  }, token);
  assert.equal(cwt.status, 201, JSON.stringify(cwt.data));

  const ov = await call("GET", `/api/v1/tax/overview?year=${year}`, undefined, token);
  assert.equal(ov.status, 200);
  assert.equal(ov.data.regime, "eight_percent");
  assert.equal(ov.data.ytd.grossSales, 500_000_00);
  assert.equal(ov.data.ytd.incomeTaxEstimate, 20_000_00);
  assert.equal(ov.data.ytd.cwtWithheld, 12_500_00);
  assert.equal(ov.data.ytd.netIncomeTaxPayable, 7_500_00);
  assert.equal(ov.data.cwtCertificates.length, 1);
  assert.equal(ov.data.regimeComparison.recommended, "eight_percent");

  // Delete CWT certificate and verify net payable returns to ₱20,000
  const del = await call("DELETE", `/api/v1/tax/cwt/${cwt.data.id}`, undefined, token);
  assert.equal(del.status, 200);
  const ov2 = await call("GET", `/api/v1/tax/overview?year=${year}`, undefined, token);
  assert.equal(ov2.data.ytd.cwtWithheld, 0);
  assert.equal(ov2.data.ytd.netIncomeTaxPayable, 20_000_00);
});

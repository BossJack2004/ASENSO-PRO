/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const DEMO_ADMIN = {
  id: "d0000000-0000-4000-8000-000000000001",
  email: "demo-admin@asensopro.com",
  password: "DemoAdmin#2026!",
  fullName: "AsensoPro Demo Admin",
};

const DEMO_LICENSE = {
  id: "d0000000-0000-4000-8000-000000000002",
  key: "PCPOS-DEMO-KAPE-2026-PRO1",
  planId: "plan_pro_yearly",
};

const CAFE_OWNER = {
  businessName: "Kapehan Demo Specialty Coffee",
  ownerName: "Mateo Villanueva",
  email: "owner@kapehan.demo",
  password: "CoffeeOwner#2026",
  contactNumber: "09171234567",
  address: "148 Leviste St., Salcedo Village, Makati City",
  tin: "248-619-305-000",
  slug: "kapehan-demo",
  industry: "cafe",
  deploymentMode: "multi_terminal",
  vatRegistered: true,
  branchName: "Makati Flagship",
  receiptHeader: "Specialty Espresso · Matcha · Croffles",
  receiptFooter: "Salamat sa pagkape! Tag us @kapehandemo",
};

const CAFE_STAFF = [
  {
    email: "manager@kapehan.demo",
    password: "StaffPass#2026",
    fullName: "Maria Clara Santos",
    roleKey: "branch_manager",
    pin: "1111",
  },
  {
    email: "cashier@kapehan.demo",
    password: "StaffPass#2026",
    fullName: "Carlo Mendoza",
    roleKey: "cashier",
    pin: "2222",
  },
  {
    email: "barista@kapehan.demo",
    password: "StaffPass#2026",
    fullName: "Jessa Mae Lim",
    roleKey: "barista",
    pin: "3333",
  },
];

const PRO_FEATURES = [
  "barcode",
  "variants",
  "modifiers",
  "combos",
  "bulk_pricing",
  "credit",
  "daily_prices",
  "split_bill",
  "digital_menu",
  "tables",
  "kitchen_tickets",
  "order_queue",
  "pickup_numbers",
  "recipes",
  "purchasing",
  "transfers",
  "delivery",
  "delivery_platforms",
  "expenses",
  "reports_pro",
  "taxes",
  "price_calculator",
  "staff_hr",
  "payroll",
  "loyalty",
  "quotations",
];

const CAFE_MODULES = [
  "variants",
  "modifiers",
  "recipes",
  "tables",
  "order_queue",
  "kitchen_tickets",
  "digital_menu",
  "barcode",
  "loyalty",
  "credit",
  "expenses",
  "reports_pro",
  "taxes",
  "price_calculator",
  "staff_hr",
  "payroll",
];

// --- Crypto helpers matching apps/api/src/crypto.ts & totp.ts ----------------

async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: 100_000 }, key, 256);
  return `pbkdf2$100000$${Buffer.from(salt).toString("base64")}$${Buffer.from(bits).toString("base64")}`;
}

async function encryptSecret(plaintext, keyB64) {
  const key = await crypto.subtle.importKey("raw", Buffer.from(keyB64, "base64"), "AES-GCM", false, ["encrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(plaintext));
  return `${Buffer.from(ct).toString("base64")}:${Buffer.from(iv).toString("base64")}`;
}

const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
function base32Decode(s) {
  const clean = s.toUpperCase().replace(/=+$/, "").replace(/\s/g, "");
  let bits = 0;
  let value = 0;
  const out = [];
  for (const c of clean) {
    const idx = B32.indexOf(c);
    if (idx < 0) throw new Error("Invalid base32 secret");
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return new Uint8Array(out);
}

async function totpNow(secretB32, timeMs = Date.now()) {
  const counter = Math.floor(timeMs / 30_000);
  const msg = new Uint8Array(8);
  new DataView(msg.buffer).setBigUint64(0, BigInt(counter));
  const key = await crypto.subtle.importKey("raw", base32Decode(secretB32), { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
  const h = new Uint8Array(await crypto.subtle.sign("HMAC", key, msg));
  const o = h[h.length - 1] & 15;
  const code = (((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3]) % 1_000_000;
  return String(code).padStart(6, "0");
}

function sqlStr(v) {
  if (v === null || v === undefined) return "NULL";
  return `'${String(v).replace(/'/g, "''")}'`;
}

function runD1(sql, isRemote) {
  const tmpFile = path.resolve("apps/api", `.seed-tmp-${isRemote ? "remote" : "local"}.sql`);
  fs.writeFileSync(tmpFile, sql, "utf8");
  try {
    const args = ["wrangler", "d1", "execute", "asensopro-db", "--cwd", "apps/api", isRemote ? "--remote" : "--local", "--file", path.basename(tmpFile)];
    const npxCmd = process.platform === "win32" ? "npx.cmd" : "npx";
    return execFileSync(npxCmd, args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], shell: process.platform === "win32" });
  } finally {
    if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
  }
}

async function apiCall(baseUrl, method, route, body, token) {
  const res = await fetch(`${baseUrl}${route}`, {
    method,
    headers: {
      ...(body !== undefined ? { "content-type": "application/json" } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { raw: text };
  }
  return { status: res.status, ok: res.ok, data };
}

function readLocalCredentialsKey() {
  const devVars = path.resolve("apps/api/.dev.vars");
  if (!fs.existsSync(devVars)) return null;
  const lines = fs.readFileSync(devVars, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const m = line.match(/^\s*CREDENTIALS_KEY\s*=\s*"?([^"\r\n]+)"?\s*$/);
    if (m) return m[1].trim();
  }
  return null;
}

async function prepareD1({ isRemote, adminHash, sharedTotpSecret }) {
  const now = new Date().toISOString();
  let totpEncSql = "totp_secret_enc"; // preserve existing 2FA if already enrolled
  if (!isRemote && sharedTotpSecret) {
    const localKey = readLocalCredentialsKey();
    if (localKey) {
      const enc = await encryptSecret(sharedTotpSecret, localKey);
      totpEncSql = sqlStr(enc);
    }
  }

  const sql = `
INSERT INTO users (id, tenant_id, email, full_name, password_hash, status, failed_logins, locked_until, must_change_password, created_at, updated_at)
VALUES (${sqlStr(DEMO_ADMIN.id)}, NULL, ${sqlStr(DEMO_ADMIN.email)}, ${sqlStr(DEMO_ADMIN.fullName)}, ${sqlStr(adminHash)}, 'active', 0, NULL, 0, ${sqlStr(now)}, ${sqlStr(now)})
ON CONFLICT (email) DO UPDATE SET
  full_name = excluded.full_name,
  password_hash = excluded.password_hash,
  status = 'active',
  failed_logins = 0,
  locked_until = NULL,
  must_change_password = 0,
  totp_secret_enc = ${totpEncSql},
  updated_at = excluded.updated_at;

INSERT OR IGNORE INTO user_roles (user_id, role_id)
SELECT u.id, r.id
FROM users u, roles r
WHERE u.email = ${sqlStr(DEMO_ADMIN.email)}
  AND r.tenant_id IS NULL
  AND r.system_role = 'provider_admin';

INSERT INTO license_keys (id, license_key, tenant_id, plan_id, status, max_branches, max_terminals, max_users, features, created_at, updated_at)
VALUES (${sqlStr(DEMO_LICENSE.id)}, ${sqlStr(DEMO_LICENSE.key)}, NULL, ${sqlStr(DEMO_LICENSE.planId)}, 'unused', 10, 30, 100, ${sqlStr(JSON.stringify(PRO_FEATURES))}, ${sqlStr(now)}, ${sqlStr(now)})
ON CONFLICT (license_key) DO UPDATE SET
  features = excluded.features,
  max_branches = excluded.max_branches,
  max_terminals = excluded.max_terminals,
  max_users = excluded.max_users,
  updated_at = excluded.updated_at;
`;
  runD1(sql, isRemote);
}

async function seedEnvironment({ label, baseUrl, isRemote, sharedTotpSecret }) {
  console.log(`\n=== Seeding ${label} (${baseUrl}) ===`);

  // 1. Provider Admin login + 2FA enrollment / verification
  let totpSecret = sharedTotpSecret ?? null;
  let loginRes = await apiCall(baseUrl, "POST", "/api/v1/auth/login", {
    email: DEMO_ADMIN.email,
    password: DEMO_ADMIN.password,
  });

  if (loginRes.ok && loginRes.data?.mustEnroll2fa) {
    const setupRes = await apiCall(baseUrl, "POST", "/api/v1/auth/2fa/setup", {}, loginRes.data.accessToken);
    if (!setupRes.ok) throw new Error(`2FA setup failed on ${label}: ${JSON.stringify(setupRes.data)}`);
    totpSecret = setupRes.data.secret;
    const code = await totpNow(totpSecret);
    const enableRes = await apiCall(
      baseUrl,
      "POST",
      "/api/v1/auth/2fa/enable",
      { pending: setupRes.data.pending, code },
      loginRes.data.accessToken,
    );
    if (!enableRes.ok) throw new Error(`2FA enable failed on ${label}: ${JSON.stringify(enableRes.data)}`);
    console.log(`  [Admin] Enrolled 2FA for ${DEMO_ADMIN.email}`);
  } else if (loginRes.status === 401 && loginRes.data?.error?.code === "totp_required") {
    if (!totpSecret) {
      // Reset totp_secret_enc to NULL once so we can capture and return the exact Base32 secret cleanly
      runD1(`UPDATE users SET totp_secret_enc = NULL WHERE email = ${sqlStr(DEMO_ADMIN.email)};`, isRemote);
      const retry = await apiCall(baseUrl, "POST", "/api/v1/auth/login", {
        email: DEMO_ADMIN.email,
        password: DEMO_ADMIN.password,
      });
      if (!retry.ok || !retry.data?.mustEnroll2fa) {
        throw new Error(`Admin re-enroll login failed on ${label}: ${JSON.stringify(retry.data)}`);
      }
      const setupRes = await apiCall(baseUrl, "POST", "/api/v1/auth/2fa/setup", {}, retry.data.accessToken);
      totpSecret = setupRes.data.secret;
      const code = await totpNow(totpSecret);
      const enableRes = await apiCall(
        baseUrl,
        "POST",
        "/api/v1/auth/2fa/enable",
        { pending: setupRes.data.pending, code },
        retry.data.accessToken,
      );
      if (!enableRes.ok) throw new Error(`2FA re-enable failed on ${label}: ${JSON.stringify(enableRes.data)}`);
      console.log(`  [Admin] Re-enrolled 2FA for ${DEMO_ADMIN.email}`);
    }
  } else if (!loginRes.ok) {
    throw new Error(`Admin login failed on ${label}: ${JSON.stringify(loginRes.data)}`);
  }

  // Verify full Admin login with TOTP + /provider/overview
  const adminTotp = await totpNow(totpSecret);
  const adminFullLogin = await apiCall(baseUrl, "POST", "/api/v1/auth/login", {
    email: DEMO_ADMIN.email,
    password: DEMO_ADMIN.password,
    totpCode: adminTotp,
  });
  if (!adminFullLogin.ok) {
    throw new Error(`Admin TOTP login verification failed on ${label}: ${JSON.stringify(adminFullLogin.data)}`);
  }
  const overviewCheck = await apiCall(baseUrl, "GET", "/api/v1/provider/overview", undefined, adminFullLogin.data.accessToken);
  if (!overviewCheck.ok) {
    throw new Error(`Provider overview check failed on ${label}: ${JSON.stringify(overviewCheck.data)}`);
  }
  console.log(`  [Admin] Verified full 2FA login + /api/v1/provider/overview (200 OK)`);

  // 2. Register or sign in as Coffee Shop Owner
  let ownerToken;
  let branchId;
  const existingOwnerLogin = await apiCall(baseUrl, "POST", "/api/v1/auth/login", {
    email: CAFE_OWNER.email,
    password: CAFE_OWNER.password,
  });

  if (existingOwnerLogin.ok) {
    ownerToken = existingOwnerLogin.data.accessToken;
    const brRes = await apiCall(baseUrl, "GET", "/api/v1/branches", undefined, ownerToken);
    branchId = brRes.data?.[0]?.id;
    console.log(`  [Cafe] Existing owner signed in (${CAFE_OWNER.email}), branch=${branchId}`);
  } else {
    const regRes = await apiCall(baseUrl, "POST", "/api/v1/auth/register", {
      ...CAFE_OWNER,
      licenseKey: DEMO_LICENSE.key,
    });
    if (!regRes.ok) throw new Error(`Cafe owner registration failed on ${label}: ${JSON.stringify(regRes.data)}`);
    ownerToken = regRes.data.accessToken;
    branchId = regRes.data.branchId;
    console.log(`  [Cafe] Registered ${CAFE_OWNER.businessName} (slug=${regRes.data.slug}, branch=${branchId})`);
  }

  // Ensure Pro license is active if existing account was on trial
  const licCheck = await apiCall(baseUrl, "GET", "/api/v1/licenses/current", undefined, ownerToken);
  if (licCheck.ok && licCheck.data?.plan_code === "trial") {
    await apiCall(baseUrl, "POST", "/api/v1/licenses/activate", { licenseKey: DEMO_LICENSE.key }, ownerToken);
  }

  // Set Business Link slug + Espresso Brand + Enabled Cafe Modules
  const linkRes = await apiCall(baseUrl, "PUT", "/api/v1/business/link", { slug: CAFE_OWNER.slug }, ownerToken);
  if (!linkRes.ok) throw new Error(`Setting business slug failed: ${JSON.stringify(linkRes.data)}`);

  const brandRes = await apiCall(
    baseUrl,
    "PUT",
    "/api/v1/business/brand",
    {
      brand: {
        displayName: CAFE_OWNER.businessName,
        primary: "#2C1810",
        accent: "#C86D2D",
      },
    },
    ownerToken,
  );
  if (!brandRes.ok) throw new Error(`Setting business brand failed: ${JSON.stringify(brandRes.data)}`);

  const modRes = await apiCall(
    baseUrl,
    "PATCH",
    "/api/v1/businesses/me",
    {
      industry: "cafe",
      deployment_mode: "multi_terminal",
      enabled_modules: CAFE_MODULES,
      receipt_header: CAFE_OWNER.receiptHeader,
      receipt_footer: CAFE_OWNER.receiptFooter,
    },
    ownerToken,
  );
  if (!modRes.ok) throw new Error(`Updating business modules failed: ${JSON.stringify(modRes.data)}`);

  // 3. Roles & Staff Accounts
  const rolesRes = await apiCall(baseUrl, "GET", "/api/v1/roles", undefined, ownerToken);
  let roles = rolesRes.data ?? [];
  let baristaRole = roles.find((r) => r.name.toLowerCase() === "barista");
  if (!baristaRole) {
    const createRole = await apiCall(
      baseUrl,
      "POST",
      "/api/v1/roles",
      {
        name: "Barista",
        permissions: [
          "products.view",
          "inventory.view",
          "pos.sell",
          "pos.hold",
          "sales.view.own",
          "shifts.operate",
          "tables.serve",
          "kitchen.view",
          "receipts.reprint",
        ],
      },
      ownerToken,
    );
    if (!createRole.ok) throw new Error(`Creating Barista role failed: ${JSON.stringify(createRole.data)}`);
    baristaRole = createRole.data;
  }

  const roleMap = {
    branch_manager: roles.find((r) => r.system_role === "branch_manager")?.id,
    cashier: roles.find((r) => r.system_role === "cashier")?.id,
    barista: baristaRole.id,
  };

  const usersRes = await apiCall(baseUrl, "GET", "/api/v1/users", undefined, ownerToken);
  const existingUsers = new Set((usersRes.data ?? []).map((u) => u.email.toLowerCase()));

  for (const st of CAFE_STAFF) {
    if (!existingUsers.has(st.email.toLowerCase())) {
      const uRes = await apiCall(
        baseUrl,
        "POST",
        "/api/v1/users",
        {
          email: st.email,
          fullName: st.fullName,
          roleId: roleMap[st.roleKey],
          branchIds: [branchId],
          password: st.password,
          pin: st.pin,
          sendEmail: false,
        },
        ownerToken,
      );
      if (!uRes.ok) throw new Error(`Creating staff ${st.email} failed: ${JSON.stringify(uRes.data)}`);
      console.log(`  [Staff] Created ${st.fullName} <${st.email}> (${st.roleKey})`);
    }
  }

  // Verify every staff account logs in cleanly via Business Link (`business: "kapehan-demo"`)
  for (const st of CAFE_STAFF) {
    const stLogin = await apiCall(baseUrl, "POST", "/api/v1/auth/login", {
      email: st.email,
      password: st.password,
      business: CAFE_OWNER.slug,
    });
    if (!stLogin.ok) throw new Error(`Business link login failed for ${st.email}: ${JSON.stringify(stLogin.data)}`);
    const meCheck = await apiCall(baseUrl, "GET", "/api/v1/auth/me", undefined, stLogin.data.accessToken);
    if (meCheck.data?.mustChangePassword) {
      throw new Error(`Staff ${st.email} unexpectedly has mustChangePassword=true`);
    }
  }
  console.log(`  [Staff] Verified Business Link login for Manager, Cashier, and Barista`);

  // 4. Categories, Ingredients & Coffee Shop Products
  const catSpecs = [
    { id: "cat-kapehan-espresso", name: "Signature Espresso", sortOrder: 1 },
    { id: "cat-kapehan-matcha", name: "Matcha & Non-Coffee", sortOrder: 2 },
    { id: "cat-kapehan-pastries", name: "Croffles & Pastries", sortOrder: 3 },
    { id: "cat-kapehan-meals", name: "All-Day Cafe Meals", sortOrder: 4 },
    { id: "cat-kapehan-ingredients", name: "Barista Ingredients", sortOrder: 99 },
  ];
  for (const c of catSpecs) {
    const cr = await apiCall(baseUrl, "POST", "/api/v1/categories", c, ownerToken);
    if (!cr.ok) throw new Error(`Category ${c.name} failed: ${JSON.stringify(cr.data)}`);
  }

  const existingProdsRes = await apiCall(baseUrl, "GET", "/api/v1/products?limit=500", undefined, ownerToken);
  const prodBySku = new Map((existingProdsRes.data?.items ?? []).map((p) => [p.sku, p]));

  const ingredients = [
    { sku: "KPH-ING-BEANS", name: "House Espresso Beans", unit: "g", cost_price: 110, selling_price: 0, min_stock: 1000, openingQty: 15000 },
    { sku: "KPH-ING-MILK", name: "Full Cream Fresh Milk", unit: "ml", cost_price: 9, selling_price: 0, min_stock: 3000, openingQty: 40000 },
    { sku: "KPH-ING-OAT", name: "Barista Oat Milk", unit: "ml", cost_price: 16, selling_price: 0, min_stock: 2000, openingQty: 15000 },
    { sku: "KPH-ING-MATCHA", name: "Uji Ceremonial Matcha Powder", unit: "g", cost_price: 850, selling_price: 0, min_stock: 250, openingQty: 2500 },
    { sku: "KPH-ING-SYRUP", name: "Condensed & Caramel Syrup", unit: "ml", cost_price: 14, selling_price: 0, min_stock: 1000, openingQty: 10000 },
  ];

  const ingIds = {};
  const stockMovements = [];

  for (const ing of ingredients) {
    let row = prodBySku.get(ing.sku);
    if (!row) {
      const r = await apiCall(
        baseUrl,
        "POST",
        "/api/v1/products",
        {
          category_id: "cat-kapehan-ingredients",
          name: ing.name,
          sku: ing.sku,
          unit: ing.unit,
          cost_price: ing.cost_price,
          selling_price: ing.selling_price,
          track_stock: true,
          is_ingredient: true,
          min_stock: ing.min_stock,
        },
        ownerToken,
      );
      if (!r.ok) throw new Error(`Ingredient ${ing.name} failed: ${JSON.stringify(r.data)}`);
      row = r.data;
      stockMovements.push({ productId: row.id, quantity: ing.openingQty });
    }
    ingIds[ing.sku] = row.id;
  }

  const espressoModifiers = [
    { group_name: "Milk Choice", name: "Full Cream Milk", price_delta: 0, min_select: 0, max_select: 1 },
    { group_name: "Milk Choice", name: "Sub Barista Oat Milk", price_delta: 4000, ingredient_id: ingIds["KPH-ING-OAT"], ingredient_qty: 180, min_select: 0, max_select: 1 },
    { group_name: "Espresso Boost", name: "Extra Espresso Shot", price_delta: 3500, ingredient_id: ingIds["KPH-ING-BEANS"], ingredient_qty: 18, min_select: 0, max_select: 2 },
    { group_name: "Sweetness", name: "Less Sweet (50%)", price_delta: 0, min_select: 0, max_select: 1 },
  ];

  const stdCupVariants = [
    { name: "Hot 8oz", price_delta: 0 },
    { name: "Iced 12oz", price_delta: 1500 },
    { name: "Iced 16oz", price_delta: 3000 },
  ];

  const menuProducts = [
    // Signature Espresso
    {
      category_id: "cat-kapehan-espresso",
      sku: "KPH-ESP-001",
      barcode: "4809012340001",
      name: "Spanish Latte",
      unit: "cup",
      cost_price: 4800,
      selling_price: 15500,
      track_stock: false,
      variants: stdCupVariants,
      modifiers: espressoModifiers,
      recipe: [
        { ingredient_id: ingIds["KPH-ING-BEANS"], quantity: 18 },
        { ingredient_id: ingIds["KPH-ING-MILK"], quantity: 180 },
        { ingredient_id: ingIds["KPH-ING-SYRUP"], quantity: 25 },
      ],
    },
    {
      category_id: "cat-kapehan-espresso",
      sku: "KPH-ESP-002",
      barcode: "4809012340002",
      name: "Sea Salt Caramel Latte",
      unit: "cup",
      cost_price: 5400,
      selling_price: 17000,
      track_stock: false,
      variants: stdCupVariants,
      modifiers: espressoModifiers,
      recipe: [
        { ingredient_id: ingIds["KPH-ING-BEANS"], quantity: 18 },
        { ingredient_id: ingIds["KPH-ING-MILK"], quantity: 180 },
        { ingredient_id: ingIds["KPH-ING-SYRUP"], quantity: 30 },
      ],
    },
    {
      category_id: "cat-kapehan-espresso",
      sku: "KPH-ESP-003",
      barcode: "4809012340003",
      name: "Cafe Americano",
      unit: "cup",
      cost_price: 2600,
      selling_price: 12000,
      track_stock: false,
      variants: [
        { name: "Hot 8oz", price_delta: 0 },
        { name: "Iced 12oz", price_delta: 1000 },
        { name: "Iced 16oz", price_delta: 2000 },
      ],
      modifiers: [
        { group_name: "Espresso Boost", name: "Extra Espresso Shot", price_delta: 3500, ingredient_id: ingIds["KPH-ING-BEANS"], ingredient_qty: 18, min_select: 0, max_select: 2 },
      ],
      recipe: [{ ingredient_id: ingIds["KPH-ING-BEANS"], quantity: 18 }],
    },
    {
      category_id: "cat-kapehan-espresso",
      sku: "KPH-ESP-004",
      barcode: "4809012340004",
      name: "Caramel Macchiato",
      unit: "cup",
      cost_price: 5200,
      selling_price: 16500,
      track_stock: false,
      variants: stdCupVariants,
      modifiers: espressoModifiers,
      recipe: [
        { ingredient_id: ingIds["KPH-ING-BEANS"], quantity: 18 },
        { ingredient_id: ingIds["KPH-ING-MILK"], quantity: 180 },
        { ingredient_id: ingIds["KPH-ING-SYRUP"], quantity: 20 },
      ],
    },
    {
      category_id: "cat-kapehan-espresso",
      sku: "KPH-ESP-005",
      barcode: "4809012340005",
      name: "Sagada Cold Brew",
      unit: "bottle",
      cost_price: 4500,
      selling_price: 15000,
      track_stock: true,
      min_stock: 12,
      openingQty: 60,
      variants: [
        { name: "Iced 12oz", price_delta: 0 },
        { name: "Sweet Cream Cold Foam 16oz", price_delta: 3000 },
      ],
    },

    // Matcha & Non-Coffee
    {
      category_id: "cat-kapehan-matcha",
      sku: "KPH-MTC-001",
      barcode: "4809012340006",
      name: "Uji Matcha Latte",
      unit: "cup",
      cost_price: 6200,
      selling_price: 17500,
      track_stock: false,
      variants: stdCupVariants,
      modifiers: [
        { group_name: "Milk Choice", name: "Sub Barista Oat Milk", price_delta: 4000, ingredient_id: ingIds["KPH-ING-OAT"], ingredient_qty: 180, min_select: 0, max_select: 1 },
        { group_name: "Sweetness", name: "Less Sweet (50%)", price_delta: 0, min_select: 0, max_select: 1 },
      ],
      recipe: [
        { ingredient_id: ingIds["KPH-ING-MATCHA"], quantity: 4 },
        { ingredient_id: ingIds["KPH-ING-MILK"], quantity: 180 },
      ],
    },
    {
      category_id: "cat-kapehan-matcha",
      sku: "KPH-MTC-002",
      barcode: "4809012340007",
      name: "Dirty Matcha Espresso",
      unit: "cup",
      cost_price: 7400,
      selling_price: 19500,
      track_stock: false,
      variants: [
        { name: "Iced 12oz", price_delta: 0 },
        { name: "Iced 16oz", price_delta: 2500 },
      ],
      modifiers: espressoModifiers,
      recipe: [
        { ingredient_id: ingIds["KPH-ING-MATCHA"], quantity: 4 },
        { ingredient_id: ingIds["KPH-ING-BEANS"], quantity: 18 },
        { ingredient_id: ingIds["KPH-ING-MILK"], quantity: 160 },
      ],
    },
    {
      category_id: "cat-kapehan-matcha",
      sku: "KPH-MTC-003",
      barcode: "4809012340008",
      name: "Tablea Tsokolate Batirol",
      unit: "cup",
      cost_price: 4800,
      selling_price: 15000,
      track_stock: false,
      variants: [
        { name: "Hot 8oz", price_delta: 0 },
        { name: "Iced 12oz", price_delta: 1500 },
      ],
      recipe: [{ ingredient_id: ingIds["KPH-ING-MILK"], quantity: 180 }],
    },
    {
      category_id: "cat-kapehan-matcha",
      sku: "KPH-MTC-004",
      barcode: "4809012340009",
      name: "Strawberry Milk Cloud",
      unit: "cup",
      cost_price: 5200,
      selling_price: 16500,
      track_stock: false,
      variants: [
        { name: "Iced 12oz", price_delta: 0 },
        { name: "Iced 16oz", price_delta: 2500 },
      ],
      recipe: [{ ingredient_id: ingIds["KPH-ING-MILK"], quantity: 200 }],
    },

    // Croffles & Pastries
    {
      category_id: "cat-kapehan-pastries",
      sku: "KPH-PST-001",
      barcode: "4809012340010",
      name: "Biscoff Cream Croffle",
      unit: "pc",
      cost_price: 5500,
      selling_price: 14500,
      track_stock: true,
      min_stock: 10,
      openingQty: 50,
    },
    {
      category_id: "cat-kapehan-pastries",
      sku: "KPH-PST-002",
      barcode: "4809012340011",
      name: "French Butter Croissant",
      unit: "pc",
      cost_price: 4200,
      selling_price: 11500,
      track_stock: true,
      min_stock: 8,
      openingQty: 45,
    },
    {
      category_id: "cat-kapehan-pastries",
      sku: "KPH-PST-003",
      barcode: "4809012340012",
      name: "Burnt Basque Cheesecake Slice",
      unit: "slice",
      cost_price: 7000,
      selling_price: 18500,
      track_stock: true,
      min_stock: 6,
      openingQty: 36,
    },
    {
      category_id: "cat-kapehan-pastries",
      sku: "KPH-PST-004",
      barcode: "4809012340013",
      name: "Dark Chocolate Sea Salt Cookie",
      unit: "pc",
      cost_price: 3400,
      selling_price: 9500,
      track_stock: true,
      min_stock: 12,
      openingQty: 60,
    },

    // All-Day Cafe Meals
    {
      category_id: "cat-kapehan-meals",
      sku: "KPH-MEL-001",
      barcode: "4809012340014",
      name: "Beef Tapa Garlic Rice Bowl",
      unit: "order",
      cost_price: 8800,
      selling_price: 22500,
      track_stock: true,
      min_stock: 8,
      openingQty: 40,
    },
    {
      category_id: "cat-kapehan-meals",
      sku: "KPH-MEL-002",
      barcode: "4809012340015",
      name: "Truffle Mushroom Cream Pasta",
      unit: "order",
      cost_price: 9200,
      selling_price: 24500,
      track_stock: true,
      min_stock: 8,
      openingQty: 35,
    },
    {
      category_id: "cat-kapehan-meals",
      sku: "KPH-MEL-003",
      barcode: "4809012340016",
      name: "Grilled Three-Cheese Panini",
      unit: "order",
      cost_price: 7200,
      selling_price: 19000,
      track_stock: true,
      min_stock: 8,
      openingQty: 40,
    },
  ];

  const createdMenuMap = new Map();
  for (const item of menuProducts) {
    let row = prodBySku.get(item.sku);
    if (!row) {
      const { openingQty, ...payload } = item;
      const r = await apiCall(baseUrl, "POST", "/api/v1/products", payload, ownerToken);
      if (!r.ok) throw new Error(`Product ${item.name} failed: ${JSON.stringify(r.data)}`);
      row = r.data;
      if (openingQty) {
        stockMovements.push({ productId: row.id, quantity: openingQty });
      }
    }
    createdMenuMap.set(item.sku, row);
  }

  if (stockMovements.length > 0) {
    const movRes = await apiCall(
      baseUrl,
      "POST",
      "/api/v1/inventory/movements",
      {
        id: "adj-kapehan-opening-stock",
        branchId,
        type: "stock_in",
        reason: "Opening cafe bar and pastry stock",
        items: stockMovements,
      },
      ownerToken,
    );
    if (!movRes.ok) throw new Error(`Opening stock failed: ${JSON.stringify(movRes.data)}`);
    console.log(`  [Inventory] Loaded opening stock for ${stockMovements.length} items`);
  }

  // 5. Cafe Floor Tables (T1 - T6) + Digital QR Menu
  const tableSpecs = [
    { id: "tbl-kapehan-1", label: "T1", seats: 2, sortOrder: 1 },
    { id: "tbl-kapehan-2", label: "T2", seats: 2, sortOrder: 2 },
    { id: "tbl-kapehan-3", label: "T3", seats: 4, sortOrder: 3 },
    { id: "tbl-kapehan-4", label: "T4", seats: 4, sortOrder: 4 },
    { id: "tbl-kapehan-5", label: "Window 5", seats: 4, sortOrder: 5 },
    { id: "tbl-kapehan-6", label: "Sofa 6", seats: 6, sortOrder: 6 },
  ];
  for (const t of tableSpecs) {
    const tr = await apiCall(baseUrl, "POST", "/api/v1/tables", { branchId, ...t }, ownerToken);
    if (!tr.ok) throw new Error(`Table ${t.label} failed: ${JSON.stringify(tr.data)}`);
  }

  const qrListRes = await apiCall(baseUrl, "GET", `/api/v1/menu-qr?branchId=${branchId}`, undefined, ownerToken);
  if ((qrListRes.data ?? []).length === 0) {
    await apiCall(baseUrl, "POST", "/api/v1/menu-qr", { branchId, label: "Counter Takeout QR", ordering: true }, ownerToken);
    await apiCall(baseUrl, "POST", "/api/v1/menu-qr", { branchId, allTables: true, ordering: true }, ownerToken);
  }
  const finalQrs = await apiCall(baseUrl, "GET", `/api/v1/menu-qr?branchId=${branchId}`, undefined, ownerToken);

  // 6. Register Web POS Terminal T01 so staff can sell right away
  const devRes = await apiCall(
    baseUrl,
    "POST",
    "/api/v1/devices",
    {
      branchId,
      hardwareFingerprint: "web-kapehan-demo-counter-t01",
      platform: "web",
      name: "Counter Web POS (T01)",
      terminalCode: "T01",
      appVersion: "0.1.0",
    },
    ownerToken,
  );
  if (!devRes.ok) throw new Error(`Device registration failed: ${JSON.stringify(devRes.data)}`);
  const deviceId = devRes.data.deviceId;
  const terminalCode = devRes.data.terminalCode;

  // 7. Customers + Sample Sales + Kitchen Ticket so dashboards & KDS are populated
  const custList = await apiCall(baseUrl, "GET", "/api/v1/customers", undefined, ownerToken);
  if ((custList.data ?? []).length === 0) {
    await apiCall(
      baseUrl,
      "POST",
      "/api/v1/customers",
      { id: "cust-kapehan-1", name: "Andrea Villanueva", contact_number: "09178881122", email: "andrea@example.com", notes: "Loves Iced Spanish Latte w/ Oat Milk" },
      ownerToken,
    );
    await apiCall(
      baseUrl,
      "POST",
      "/api/v1/customers",
      { id: "cust-kapehan-2", name: "Lola Remedios Cruz", contact_number: "09182223344", sc_pwd_type: "SC", sc_pwd_id: "MKT-SC-084211" },
      ownerToken,
    );
  }

  const spanishLatte = createdMenuMap.get("KPH-ESP-001");
  const matchaLatte = createdMenuMap.get("KPH-MTC-001");
  const croffle = createdMenuMap.get("KPH-PST-001");
  const tapaBowl = createdMenuMap.get("KPH-MEL-001");
  const basqueCake = createdMenuMap.get("KPH-PST-003");

  const sampleSales = [
    {
      idempotencyKey: "seed-sale-kapehan-001",
      docNumber: `SI-${terminalCode}-00000001`,
      channel: "dine_in",
      lines: [
        { productId: spanishLatte.id, name: "Spanish Latte (Iced 12oz)", unitPrice: 17000, quantity: 2 },
        { productId: croffle.id, name: croffle.name, unitPrice: 14500, quantity: 1 },
      ],
      payments: [{ method: "cash", amount: 50000 }],
    },
    {
      idempotencyKey: "seed-sale-kapehan-002",
      docNumber: `SI-${terminalCode}-00000002`,
      channel: "takeout",
      lines: [
        { productId: matchaLatte.id, name: "Uji Matcha Latte (Iced 16oz)", unitPrice: 20500, quantity: 1 },
        { productId: basqueCake.id, name: basqueCake.name, unitPrice: 18500, quantity: 1 },
      ],
      payments: [{ method: "gcash", amount: 39000, reference: "GC-90841221" }],
    },
    {
      idempotencyKey: "seed-sale-kapehan-003",
      docNumber: `SI-${terminalCode}-00000003`,
      channel: "dine_in",
      lines: [
        { productId: tapaBowl.id, name: tapaBowl.name, unitPrice: 22500, quantity: 2 },
        { productId: spanishLatte.id, name: "Spanish Latte (Hot 8oz)", unitPrice: 15500, quantity: 2 },
      ],
      payments: [{ method: "credit_card", amount: 76000, cardLast4: "4821" }],
    },
  ];

  let firstSaleId = "seed-sale-kapehan-001";
  for (const s of sampleSales) {
    const sr = await apiCall(
      baseUrl,
      "POST",
      "/api/v1/sales",
      {
        branchId,
        deviceId,
        localCreatedAt: new Date().toISOString(),
        ...s,
      },
      ownerToken,
    );
    if (!sr.ok) throw new Error(`Sample sale ${s.docNumber} failed: ${JSON.stringify(sr.data)}`);
    if (s.idempotencyKey === "seed-sale-kapehan-001" && sr.data?.saleId) {
      firstSaleId = sr.data.saleId;
    }
  }

  // Create one live barista ticket on the KDS queue so Barista sees an active order
  const ktRes = await apiCall(
    baseUrl,
    "POST",
    "/api/v1/kitchen/tickets",
    {
      id: "kt-kapehan-demo-001",
      branchId,
      sourceType: "sale",
      sourceId: firstSaleId,
      channel: "dine_in",
      tableLabel: "T3",
      label: "Andrea V.",
      items: [
        { name: "Spanish Latte (Iced 12oz)", quantity: 2, modifiers: ["Sub Barista Oat Milk", "Less Sweet (50%)"], notes: "Extra ice" },
        { name: "Biscoff Cream Croffle", quantity: 1, modifiers: [], notes: "Serve warm" },
      ],
    },
    ownerToken,
  );
  if (!ktRes.ok) throw new Error(`Kitchen ticket failed: ${JSON.stringify(ktRes.data)}`);

  const counterQr = (finalQrs.data ?? []).find((q) => !q.table_id) ?? finalQrs.data?.[0];
  console.log(`  [Cafe] Seeded ${menuProducts.length} menu products + ${ingredients.length} ingredients + 6 tables + terminal ${terminalCode}`);

  return {
    totpSecret,
    counterQrToken: counterQr?.token ?? null,
    menuCount: menuProducts.length,
  };
}

async function resolveLocalApiUrl() {
  for (const candidate of ["http://127.0.0.1:8788", "http://127.0.0.1:8787", "http://localhost:8787"]) {
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        const res = await fetch(`${candidate}/api/v1/health`);
        if (res.ok) return candidate;
      } catch {
        // wait for miniflare reload
      }
      await new Promise((r) => setTimeout(r, 500));
    }
  }
  return "http://127.0.0.1:8787";
}

async function main() {
  const target = process.argv[2] ?? "both"; // "remote" | "local" | "both"
  const adminHash = await hashPassword(DEMO_ADMIN.password);

  let sharedTotpSecret = process.argv[3] ?? null;

  if (target === "remote" || target === "both") {
    await prepareD1({ isRemote: true, adminHash, sharedTotpSecret });
    const prodResult = await seedEnvironment({
      label: "PRODUCTION",
      baseUrl: "https://asensopro.pages.dev",
      isRemote: true,
      sharedTotpSecret,
    });
    sharedTotpSecret = prodResult.totpSecret;
    console.log("\n--- PRODUCTION SUMMARY ---");
    console.log(JSON.stringify(prodResult, null, 2));
  }

  if (target === "local" || target === "both") {
    await prepareD1({ isRemote: false, adminHash, sharedTotpSecret });
    const localUrl = await resolveLocalApiUrl();
    const localResult = await seedEnvironment({
      label: "LOCAL DEV",
      baseUrl: localUrl,
      isRemote: false,
      sharedTotpSecret,
    });
    console.log("\n--- LOCAL SUMMARY ---");
    console.log(JSON.stringify(localResult, null, 2));
  }
}

main().catch((err) => {
  console.error("SEED ERROR:", err);
  process.exit(1);
});

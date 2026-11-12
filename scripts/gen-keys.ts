/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

// Prints fresh values for every Worker secret. Run once per environment:
//   npx tsx scripts/gen-keys.ts
// then pipe each value into `wrangler secret put NAME`.
const kp = (await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"])) as CryptoKeyPair;
const rand = (n: number) => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(n))));

const secrets = {
  JWT_SECRET: rand(48),
  LICENSE_PRIVATE_JWK: JSON.stringify(await crypto.subtle.exportKey("jwk", kp.privateKey)),
  LICENSE_PUBLIC_JWK: JSON.stringify(await crypto.subtle.exportKey("jwk", kp.publicKey)),
  CREDENTIALS_KEY: rand(32),
  MOCK_WEBHOOK_SECRET: rand(24),
};
for (const [k, v] of Object.entries(secrets)) console.log(`${k}=${v}`);
console.error("\nLICENSE_PUBLIC_JWK also goes into the POS apps' build config so devices can verify license tokens offline.");

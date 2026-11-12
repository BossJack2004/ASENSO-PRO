/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

/**
 * Offline license authorization.
 *
 * The API signs a short JSON payload with an Ed25519 private key. Each POS
 * device stores the latest token and verifies it with the public key, so it
 * can confirm its entitlement without internet and without holding a secret.
 */

export type LicenseStatus = "unused" | "active" | "suspended" | "expired" | "cancelled";

export interface LicensePayload {
  v: 1;
  licenseId: string;
  tenantId: string;
  deviceId: string;
  planCode: string;
  features: string[];
  maxBranches: number;
  maxTerminals: number;
  maxUsers: number;
  status: LicenseStatus;
  /** ISO timestamps */
  issuedAt: string;
  expiresAt: string;
  /** Days the device may run on this token without reaching the server. */
  offlineGraceDays: number;
  /** Days after expiresAt before restrictions apply (subscription grace period). */
  renewalGraceDays: number;
}

const enc = new TextEncoder();
const dec = new TextDecoder();

function b64url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function unb64url(s: string): Uint8Array<ArrayBuffer> {
  const pad = s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4);
  const bin = atob(pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export async function signLicense(payload: LicensePayload, privateKey: CryptoKey): Promise<string> {
  const body = enc.encode(JSON.stringify(payload));
  const sig = new Uint8Array(await crypto.subtle.sign("Ed25519", privateKey, body));
  return `${b64url(body)}.${b64url(sig)}`;
}

export async function verifyLicense(token: string, publicKey: CryptoKey): Promise<LicensePayload> {
  const [body, sig] = token.split(".");
  if (!body || !sig) throw new Error("malformed license token");
  const bodyBytes = unb64url(body);
  const ok = await crypto.subtle.verify("Ed25519", publicKey, unb64url(sig), bodyBytes);
  if (!ok) throw new Error("license signature is invalid");
  const payload = JSON.parse(dec.decode(bodyBytes)) as LicensePayload;
  if (payload.v !== 1) throw new Error("unsupported license token version");
  return payload;
}

function cleanEd25519Jwk(jwk: JsonWebKey): JsonWebKey {
  // Node exports alg:"Ed25519", whereas Cloudflare workerd follows RFC 8037 ("EdDSA")
  // and throws DataError when alg is "Ed25519". Omitting optional alg works in both runtimes.
  const copy: JsonWebKey = { ...jwk };
  delete copy.alg;
  return copy;
}

export async function importLicenseKeys(jwkPrivate?: JsonWebKey, jwkPublic?: JsonWebKey) {
  return {
    privateKey: jwkPrivate ? await crypto.subtle.importKey("jwk", cleanEd25519Jwk(jwkPrivate), { name: "Ed25519" }, false, ["sign"]) : undefined,
    publicKey: jwkPublic ? await crypto.subtle.importKey("jwk", cleanEd25519Jwk(jwkPublic), { name: "Ed25519" }, false, ["verify"]) : undefined,
  };
}

export type LicenseMode =
  /** Everything allowed. */
  | "full"
  /** Allowed, but the UI must warn the user. */
  | "grace"
  /**
   * New sales are blocked. Viewing history, exporting, backing up and syncing
   * pending transactions stay allowed. Pending data is never deleted.
   */
  | "restricted";

export interface LicenseEvaluation {
  mode: LicenseMode;
  reasons: string[];
}

const DAY = 86_400_000;

export function evaluateLicense(p: LicensePayload, now: Date, lastServerContact: Date): LicenseEvaluation {
  const reasons: string[] = [];
  let mode: LicenseMode = "full";
  const worsen = (m: LicenseMode, why: string) => {
    reasons.push(why);
    if (m === "restricted" || (m === "grace" && mode === "full")) mode = m;
  };

  if (p.status === "suspended" || p.status === "cancelled" || p.status === "unused") {
    worsen("restricted", `license is ${p.status}`);
  }

  const expires = Date.parse(p.expiresAt);
  if (now.getTime() > expires + p.renewalGraceDays * DAY) worsen("restricted", "subscription expired and renewal grace period ended");
  else if (now.getTime() > expires || p.status === "expired") worsen("grace", "subscription expired; renewal grace period active");

  const offlineFor = now.getTime() - lastServerContact.getTime();
  if (offlineFor > p.offlineGraceDays * DAY) worsen("restricted", `device has not reached the server for over ${p.offlineGraceDays} days`);
  else if (offlineFor > (p.offlineGraceDays * DAY) / 2) worsen("grace", "device should connect to renew its authorization");

  return { mode, reasons };
}

export function hasFeature(p: Pick<LicensePayload, "features">, feature: string): boolean {
  return p.features.includes(feature) || p.features.includes("*");
}

/** Human-typed license key, e.g. PCPOS-7KQ2-M9XD-4TWA-H3NE. No 0/O/1/I to avoid misreads. */
export function generateLicenseKey(random: (n: number) => Uint8Array = (n) => crypto.getRandomValues(new Uint8Array(n))): string {
  const alphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
  const bytes = random(16);
  const groups: string[] = [];
  for (let g = 0; g < 4; g++) {
    let s = "";
    for (let i = 0; i < 4; i++) s += alphabet[bytes[g * 4 + i] % alphabet.length];
    groups.push(s);
  }
  return `PCPOS-${groups.join("-")}`;
}

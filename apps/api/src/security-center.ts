/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

import { all, first, nowIso, stmt, uuid, type D1Database } from "./db.js";
import { redact } from "./crypto.js";
import { auditStmt, requireProvider, type Ctx } from "./context.js";
import { badRequest, forbidden, json, notFound, readJson, v, type Router } from "./http.js";
import { notifyAdmin } from "./notify.js";
import { storageUsage } from "./routes/provider-suite.js";
import { clearSettingsCache, setting } from "./settings.js";

export type SecuritySeverity = "critical" | "high" | "medium" | "low";

export type SecurityEventKind =
  | "rate_limit_flood"
  | "brute_force_lockout"
  | "totp_brute_force"
  | "pin_brute_force"
  | "token_reuse_attempt"
  | "malformed_jwt"
  | "csrf_blocked"
  | "webhook_bad_signature"
  | "malicious_upload"
  | "payload_oversized"
  | "uri_oversized"
  | "ip_blocked_hit";

export interface SecurityEventInput {
  kind: SecurityEventKind;
  severity: SecuritySeverity;
  ip: string;
  method?: string | null;
  path?: string | null;
  targetEmail?: string | null;
  userId?: string | null;
  tenantId?: string | null;
  summary: string;
  detail?: Record<string, unknown>;
}

const EVENT_GUIDANCE: Record<SecurityEventKind, { label: string; remediation: string }> = {
  rate_limit_flood: {
    label: "L7 DDoS / Rate-Limit Flood",
    remediation: "Automatic 429 shield is already dropping traffic from this IP. Block the IP for 24 hours or permanently if the flood repeats.",
  },
  brute_force_lockout: {
    label: "Password Brute-Force Lockout",
    remediation: "Account was automatically locked for 15 minutes after 5 wrong passwords. Block the attacker IP, or unlock the account if it was the legitimate user.",
  },
  totp_brute_force: {
    label: "2FA Code Brute-Force",
    remediation: "Someone knew the password and guessed wrong 6-digit authenticator codes. Revoke active sessions, block the IP, and ask the user to rotate their password.",
  },
  pin_brute_force: {
    label: "Staff PIN Brute-Force Lockout",
    remediation: "5 wrong PIN entries locked this staff member on a shared terminal. Verify terminal physical access or unlock the staff account if accidental.",
  },
  token_reuse_attempt: {
    label: "Replayed Refresh Token",
    remediation: "A single-use refresh token was submitted a second time and the session was revoked automatically. Revoke all remaining sessions for this user and block the IP.",
  },
  malformed_jwt: {
    label: "Forged / Tampered Bearer JWT",
    remediation: "Request carried an invalid HMAC signature, non-HS256 algorithm, or malformed JWT structure. Block the source IP if repeated.",
  },
  csrf_blocked: {
    label: "Cross-Site Request Forgery (CSRF)",
    remediation: "Next.js BFF blocked a cross-site state-changing request via Sec-Fetch-Site / Origin checks. Block the IP if automated.",
  },
  webhook_bad_signature: {
    label: "Forged Webhook Signature",
    remediation: "Webhook request failed constant-time HMAC verification (HitPay, Viber, GrabFood, or Foodpanda). Verify webhook secret in Settings or block the spoofed IP.",
  },
  malicious_upload: {
    label: "Disguised File Upload Rejected",
    remediation: "Uploaded file magic bytes did not match JPEG, PNG, or WebP. Review the authenticated user's sessions or suspend the tenant if abusive.",
  },
  payload_oversized: {
    label: "Oversized Payload Bomb (HTTP 413)",
    remediation: "Request exceeded body byte limits before parsing. Block the IP if repeated.",
  },
  uri_oversized: {
    label: "Oversized URL Attempt (HTTP 414)",
    remediation: "Request URL exceeded 4,096 characters and was dropped before routing. Block the IP if repeated.",
  },
  ip_blocked_hit: {
    label: "Blocked IP Attempted Access",
    remediation: "An IP on your active blocklist tried to hit the API again and received 403.",
  },
};

/**
 * Per-DB caches keyed by WeakMap so unit tests with separate in-memory SQLite
 * instances stay isolated while production Worker isolates avoid extra D1 writes.
 */
const writeThrottleByDb = new WeakMap<D1Database, Map<string, { win: number; writes: number }>>();
const ipBlockCacheByDb = new WeakMap<D1Database, Map<string, { blocked: boolean; untilMs: number | null; checkedAt: number }>>();

function getThrottleMap(db: D1Database) {
  let m = writeThrottleByDb.get(db);
  if (!m) {
    m = new Map();
    writeThrottleByDb.set(db, m);
  }
  return m;
}

function getIpBlockCache(db: D1Database) {
  let m = ipBlockCacheByDb.get(db);
  if (!m) {
    m = new Map();
    ipBlockCacheByDb.set(db, m);
  }
  return m;
}

export function invalidateIpBlockCache(db: D1Database, ip?: string): void {
  const m = ipBlockCacheByDb.get(db);
  if (!m) return;
  if (ip) m.delete(ip);
  else m.clear();
}

function allowTelemetryWrite(db: D1Database, key: string, maxPerMinute = 5): boolean {
  const m = getThrottleMap(db);
  const win = Math.floor(Date.now() / 60_000);
  const cur = m.get(key);
  if (cur && cur.win === win) {
    cur.writes += 1;
    return cur.writes <= maxPerMinute;
  }
  if (m.size >= 4096) {
    for (const [k, v] of m) {
      if (v.win < win || m.size >= 4096) m.delete(k);
      if (m.size < 3072) break;
    }
  }
  m.set(key, { win, writes: 1 });
  return true;
}

/**
 * Checks if `ip` is actively blocked in `blocked_ips`.
 * Cached per isolate for 15 seconds and invalidated immediately on manual block/unblock.
 */
export async function isIpBlocked(db: D1Database, ip: string): Promise<boolean> {
  if (!ip || ip === "unknown" || ip === "cron") return false;
  const cache = getIpBlockCache(db);
  const now = Date.now();
  const cached = cache.get(ip);
  if (cached && now - cached.checkedAt < 15_000) {
    if (!cached.blocked) return false;
    if (cached.untilMs === null || cached.untilMs > now) return true;
  }
  try {
    const row = await first<{ ip: string; expires_at: string | null }>(
      db,
      "SELECT ip, expires_at FROM blocked_ips WHERE ip = ?",
      ip,
    );
    const untilMs = row?.expires_at ? Date.parse(row.expires_at) : null;
    const blocked = !!row && (untilMs === null || untilMs > now);
    if (cache.size >= 4096) cache.clear();
    cache.set(ip, { blocked, untilMs, checkedAt: now });
    if (blocked && allowTelemetryWrite(db, `ip_hit|${ip}`, 3)) {
      await stmt(db, "UPDATE blocked_ips SET hit_count = hit_count + 1 WHERE ip = ?", ip).run().catch(() => undefined);
    }
    return blocked;
  } catch {
    return false;
  }
}

/**
 * Records or aggregates a security threat in D1 (`security_events`).
 * Deduplicates repeated hits from the same `kind + ip + target` inside a 5-minute
 * bucket so high-rate attacks never bloat D1.
 */
export async function logSecurityEvent(ctx: Pick<Ctx, "db" | "env" | "ip" | "waitUntil">, input: SecurityEventInput): Promise<void> {
  const ip = (input.ip || ctx.ip || "unknown").trim().slice(0, 80);
  const throttleKey = `${input.kind}|${ip}|${input.targetEmail ?? input.userId ?? ""}`;
  if (!allowTelemetryWrite(ctx.db, throttleKey, 5)) return;

  const bucket = Math.floor(Date.now() / (5 * 60_000));
  const dedupeKey = `${input.kind}|${ip}|${input.targetEmail ?? input.userId ?? "-"}|${bucket}`;
  const now = nowIso();
  const guidance = EVENT_GUIDANCE[input.kind];
  const detailJson = JSON.stringify(
    redact({
      label: guidance.label,
      remediation: guidance.remediation,
      ...(input.detail ?? {}),
    }),
  );

  const task = (async () => {
    try {
      const row = await stmt(
        ctx.db,
        `INSERT INTO security_events (
           id, dedupe_key, kind, severity, ip, method, path, target_email, user_id, tenant_id,
           summary, detail, hit_count, status, first_seen_at, last_seen_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'open', ?, ?)
         ON CONFLICT(dedupe_key) DO UPDATE SET
           hit_count = security_events.hit_count + 1,
           last_seen_at = excluded.last_seen_at,
           summary = excluded.summary,
           detail = excluded.detail,
           status = CASE WHEN security_events.status = 'blocked' THEN 'blocked' ELSE 'open' END
         RETURNING hit_count`,
        uuid(),
        dedupeKey,
        input.kind,
        input.severity,
        ip,
        input.method ? input.method.slice(0, 16) : null,
        input.path ? input.path.slice(0, 300) : null,
        input.targetEmail ? input.targetEmail.slice(0, 160) : null,
        input.userId ?? null,
        input.tenantId ?? null,
        input.summary.slice(0, 400),
        detailJson,
        now,
        now,
      ).first<{ hit_count: number }>();

      // Notify provider admin on the first occurrence of any critical/high event in the window.
      if ((row?.hit_count ?? 1) === 1 && (input.severity === "critical" || input.severity === "high")) {
        await notifyAdmin(
          { db: ctx.db, env: ctx.env, ip },
          "security",
          `[${input.severity.toUpperCase()}] ${guidance.label}: ${input.summary} (IP ${ip})`,
        );
      }
    } catch {
      // Telemetry must never crash request handling.
    }
  })();

  if (ctx.waitUntil) ctx.waitUntil(task);
  else await task;
}

export async function isBootstrapDisabledInDb(db: D1Database): Promise<boolean> {
  const row = await first<{ value: string | null }>(
    db,
    "SELECT value FROM platform_settings WHERE key = 'security.bootstrap_disabled'",
  ).catch(() => null);
  return row?.value === "1";
}

export interface PostureFinding {
  id: string;
  severity: SecuritySeverity;
  status: "open" | "pass";
  title: string;
  description: string;
  affectedCount: number;
  affectedItems?: string[];
  fixAction?: string;
  fixPayload?: Record<string, unknown>;
  fixLabel?: string;
  href?: string;
}

export async function evaluateSecurityPosture(ctx: Ctx): Promise<{
  score: number;
  findings: PostureFinding[];
  controls: { id: string; title: string; detail: string; status: "pass" }[];
  lockedUsers: { id: string; email: string; full_name: string; tenant_id: string | null; locked_until: string }[];
}> {
  const now = nowIso();
  const dayAgo = new Date(Date.now() - 86_400_000).toISOString();

  const [
    bootstrapDisabled,
    providerNo2fa,
    ownersNo2fa,
    lockedUsers,
    staleSessions,
    openHighEvents,
    storage,
    viberReceiver,
    notifyEmail,
    brevoKey,
  ] = await Promise.all([
    isBootstrapDisabledInDb(ctx.db),
    all<{ id: string; email: string; full_name: string }>(
      ctx.db,
      "SELECT id, email, full_name FROM users WHERE tenant_id IS NULL AND status = 'active' AND totp_secret_enc IS NULL",
    ),
    all<{ email: string; business_name: string }>(
      ctx.db,
      `SELECT u.email, b.name AS business_name
         FROM users u
         JOIN user_roles ur ON ur.user_id = u.id
         JOIN roles r ON r.id = ur.role_id AND r.system_role = 'owner'
         JOIN businesses b ON b.tenant_id = u.tenant_id
        WHERE u.status = 'active' AND u.totp_secret_enc IS NULL
        LIMIT 50`,
    ),
    all<{ id: string; email: string; full_name: string; tenant_id: string | null; locked_until: string }>(
      ctx.db,
      "SELECT id, email, full_name, tenant_id, locked_until FROM users WHERE locked_until IS NOT NULL AND locked_until > ? ORDER BY locked_until DESC LIMIT 50",
      now,
    ),
    first<{ n: number }>(
      ctx.db,
      "SELECT COUNT(*) AS n FROM sessions WHERE revoked_at IS NOT NULL OR expires_at < ?",
      now,
    ),
    all<{ ip: string; kind: string; hits: number }>(
      ctx.db,
      `SELECT ip, kind, SUM(hit_count) AS hits
         FROM security_events
        WHERE status = 'open' AND severity IN ('critical', 'high') AND last_seen_at > ?
          AND ip NOT IN (SELECT ip FROM blocked_ips WHERE expires_at IS NULL OR expires_at > ?)
        GROUP BY ip, kind
        ORDER BY hits DESC
        LIMIT 20`,
      dayAgo,
      now,
    ),
    storageUsage(ctx),
    setting(ctx, "viber.receiver_id"),
    setting(ctx, "notify.email"),
    setting(ctx, "brevo.api_key"),
  ]);

  const bootstrapOpen = ctx.env.ALLOW_PROVIDER_BOOTSTRAP === "1" && !bootstrapDisabled;
  const staleCount = staleSessions?.n ?? 0;
  const externalAlertsReady = Boolean(viberReceiver || (notifyEmail && brevoKey));

  const findings: PostureFinding[] = [
    {
      id: "bootstrap_flag",
      severity: "critical",
      status: bootstrapOpen ? "open" : "pass",
      title: bootstrapOpen ? "Provider bootstrap flag is still open" : "Provider bootstrap endpoint is locked",
      description: bootstrapOpen
        ? "ALLOW_PROVIDER_BOOTSTRAP=1 is active. Lock bootstrap permanently so no one can ever invoke /api/v1/auth/provider-bootstrap."
        : "One-time provider admin bootstrap is disabled and cannot be invoked.",
      affectedCount: bootstrapOpen ? 1 : 0,
      ...(bootstrapOpen
        ? {
            fixAction: "disable_bootstrap",
            fixLabel: "Lock bootstrap permanently",
          }
        : {}),
    },
    {
      id: "provider_2fa",
      severity: "critical",
      status: providerNo2fa.length > 0 ? "open" : "pass",
      title: providerNo2fa.length > 0 ? `${providerNo2fa.length} provider admin account(s) without 2FA` : "All provider admin accounts have 2FA enabled",
      description:
        providerNo2fa.length > 0
          ? "Provider console endpoints reject staff without TOTP 2FA, but unenrolled staff accounts still hold valid passwords. Enroll 2FA or revoke their sessions."
          : "Every active Precodes provider staff account is protected by TOTP two-factor authentication.",
      affectedCount: providerNo2fa.length,
      affectedItems: providerNo2fa.map((u) => `${u.full_name} (${u.email})`),
      ...(providerNo2fa.length > 0
        ? {
            href: "/provider/admin",
            fixAction: "revoke_unenrolled_provider_sessions",
            fixLabel: "Sign out unenrolled staff",
          }
        : {}),
    },
    {
      id: "active_attackers",
      severity: "high",
      status: openHighEvents.length > 0 ? "open" : "pass",
      title: openHighEvents.length > 0 ? `${openHighEvents.length} unblocked high-severity threat source(s) in the last 24h` : "No unblocked high-severity threat sources",
      description:
        openHighEvents.length > 0
          ? "High or critical attack events were recorded from IP addresses that are not yet on your active blocklist."
          : "All recent high/critical attack sources have been blocked or resolved.",
      affectedCount: openHighEvents.length,
      affectedItems: openHighEvents.slice(0, 6).map((e) => `${e.ip} (${EVENT_GUIDANCE[e.kind as SecurityEventKind]?.label ?? e.kind}, ${e.hits} hit${e.hits === 1 ? "" : "s"})`),
      ...(openHighEvents.length > 0
        ? {
            fixAction: "block_open_threat_ips",
            fixLabel: "Block attacker IPs (24h)",
          }
        : {}),
    },
    {
      id: "locked_accounts",
      severity: "medium",
      status: lockedUsers.length > 0 ? "open" : "pass",
      title: lockedUsers.length > 0 ? `${lockedUsers.length} account(s) currently locked after failed sign-ins` : "No locked-out user accounts",
      description:
        lockedUsers.length > 0
          ? "Brute-force protection locked these accounts for 15 minutes. Unlock legitimate users in one click or block the attacking IP below."
          : "Zero user or staff accounts are currently in brute-force lockout.",
      affectedCount: lockedUsers.length,
      affectedItems: lockedUsers.map((u) => `${u.full_name} (${u.email}) — until ${u.locked_until.slice(11, 16)} UTC`),
      ...(lockedUsers.length > 0
        ? {
            fixAction: "unlock_all_users",
            fixLabel: "Unlock all accounts",
          }
        : {}),
    },
    {
      id: "alert_channels",
      severity: "medium",
      status: externalAlertsReady ? "pass" : "open",
      title: externalAlertsReady ? "Real-time external security alerts connected" : "External email / Viber attack notifications not set",
      description: externalAlertsReady
        ? "Critical and high-severity attacks notify you automatically via Viber or email in addition to this dashboard."
        : "Critical attacks are logged here in real time, but Brevo email or Viber bot alerts are not configured yet for off-dashboard push alerts.",
      affectedCount: externalAlertsReady ? 0 : 1,
      ...(!externalAlertsReady ? { href: "/provider/settings" } : {}),
    },
    {
      id: "owner_2fa",
      severity: "low",
      status: ownersNo2fa.length > 0 ? "open" : "pass",
      title: ownersNo2fa.length > 0 ? `${ownersNo2fa.length} business owner(s) have not turned on 2FA yet` : "All business owners use 2FA",
      description:
        ownersNo2fa.length > 0
          ? "Optional TOTP 2FA protects merchant owners against phished passwords. Send a one-click banner reminder to their dashboards."
          : "Every active business owner account has TOTP 2FA enabled.",
      affectedCount: ownersNo2fa.length,
      affectedItems: ownersNo2fa.slice(0, 6).map((o) => `${o.business_name} (${o.email})`),
      ...(ownersNo2fa.length > 0
        ? {
            fixAction: "announce_2fa_reminder",
            fixLabel: "Send 2FA reminder banner",
          }
        : {}),
    },
    {
      id: "stale_sessions",
      severity: "low",
      status: staleCount > 25 ? "open" : "pass",
      title: staleCount > 25 ? `${staleCount} revoked or expired sessions awaiting cleanup` : `Session table clean (${staleCount} revoked/expired row${staleCount === 1 ? "" : "s"})`,
      description:
        staleCount > 25
          ? "Revoked and expired refresh sessions are cleaned up by the daily cron, or you can purge them immediately."
          : "Single-use refresh token rotation and session hygiene are healthy.",
      affectedCount: staleCount,
      ...(staleCount > 0
        ? {
            fixAction: "purge_stale_sessions",
            fixLabel: "Purge stale sessions now",
          }
        : {}),
    },
    {
      id: "storage_headroom",
      severity: storage.percent >= 80 ? "high" : "low",
      status: storage.percent >= 80 ? "open" : "pass",
      title: storage.percent >= 80 ? `D1 database at ${storage.percent}% capacity` : `D1 database headroom healthy (${storage.percent}% used)`,
      description: `${Math.round((storage.usedBytes / 1_048_576) * 10) / 10} MB used of ${Math.round(storage.limitBytes / 1_048_576)} MB cap.`,
      affectedCount: storage.percent >= 80 ? 1 : 0,
      ...(storage.percent >= 80 ? { href: "/provider/usage" } : {}),
    },
  ];

  // Weighted security posture score (0 - 100)
  let penalty = 0;
  for (const f of findings) {
    if (f.status !== "open") continue;
    if (f.severity === "critical") penalty += 25;
    else if (f.severity === "high") penalty += 15;
    else if (f.severity === "medium") penalty += 7;
    else penalty += 2;
  }
  const score = Math.max(0, 100 - penalty);

  const controls: { id: string; title: string; detail: string; status: "pass" }[] = [
    {
      id: "pbkdf2",
      title: "PBKDF2-HMAC-SHA256 (100k iterations) + timing-safe comparison",
      detail: "Protects user passwords, staff PINs, and offline POS credentials against GPU cracking and timing enumeration.",
      status: "pass",
    },
    {
      id: "aes_gcm",
      title: "AES-256-GCM credential & TOTP secret encryption",
      detail: "Encrypts 2FA secrets, API keys, and delivery webhook credentials with unique 96-bit IVs.",
      status: "pass",
    },
    {
      id: "jwt_session",
      title: "Strict HS256 JWT + single-use rotating refresh tokens",
      detail: "15-minute access tokens stored in HttpOnly cookies; replaying a used refresh token revokes the session.",
      status: "pass",
    },
    {
      id: "ddos_l7",
      title: "Edge + Worker + D1 multi-layer L7 DDoS shield",
      detail: "Cloudflare Anycast L3/L4/WAF + Pages Edge rate limiter + D1 per-route limits + isolate hotBlocked zero-write cache.",
      status: "pass",
    },
    {
      id: "csrf_headers",
      title: "CSRF Origin/Sec-Fetch-Site guard + strict CSP & HSTS",
      detail: "Blocks cross-site mutations, clickjacking (X-Frame-Options: DENY), and MIME/SVG script uploads (magic-byte sniffing).",
      status: "pass",
    },
    {
      id: "pos_binary",
      title: "Desktop/Mobile POS PIN lockout, role guards & token-scrubbed backups",
      detail: "5-strike SQLite PIN lockout, Owner-PIN backup restore guard, HTTPS enforcement, and obfuscated AOT release builds.",
      status: "pass",
    },
  ];

  return { score, findings, controls, lockedUsers };
}

export async function securityOverviewCounts(ctx: Ctx): Promise<{
  security_open_events: number;
  security_critical_events: number;
  security_blocked_ips: number;
  security_attacks_24h: number;
}> {
  const now = nowIso();
  const dayAgo = new Date(Date.now() - 86_400_000).toISOString();
  const row = await first<{
    security_open_events: number;
    security_critical_events: number;
    security_blocked_ips: number;
    security_attacks_24h: number;
  }>(
    ctx.db,
    `SELECT
       (SELECT COUNT(*) FROM security_events WHERE status = 'open') AS security_open_events,
       (SELECT COUNT(*) FROM security_events WHERE status = 'open' AND severity IN ('critical', 'high')) AS security_critical_events,
       (SELECT COUNT(*) FROM blocked_ips WHERE expires_at IS NULL OR expires_at > ?1) AS security_blocked_ips,
       (SELECT COALESCE(SUM(hit_count), 0) FROM security_events WHERE last_seen_at > ?2) AS security_attacks_24h`,
    now,
    dayAgo,
  ).catch(() => null);
  return (
    row ?? {
      security_open_events: 0,
      security_critical_events: 0,
      security_blocked_ips: 0,
      security_attacks_24h: 0,
    }
  );
}

const VALID_IP_RE = /^[0-9a-fA-F:.]{3,64}$/;

export function registerSecurityCenterRoutes(r: Router<Ctx>): void {
  /**
   * Internal-only endpoint called by the Pages Edge Worker (`_worker.js`) or
   * Next.js BFF (`verifyCsrf`) over Cloudflare Service Binding (`https://api.internal`).
   * Public requests through `_worker.js` are blocked from `/api/v1/internal/*`.
   */
  r.post("/api/v1/internal/security-event", async (req, ctx) => {
    const host = new URL(req.url).hostname.toLowerCase();
    if (host !== "api.internal" && host !== "127.0.0.1" && host !== "localhost") {
      throw notFound("route");
    }
    const b = await readJson(req);
    const kind = v.oneOf(b, "kind", [
      "rate_limit_flood",
      "csrf_blocked",
      "payload_oversized",
      "uri_oversized",
    ] as const);
    const severity = v.oneOf(b, "severity", ["critical", "high", "medium", "low"] as const, { optional: true }) ?? "high";
    const ip = v.str(b, "ip", { max: 80 });
    const method = v.str(b, "method", { optional: true, max: 16 });
    const path = v.str(b, "path", { optional: true, max: 300 });
    const summary = v.str(b, "summary", { max: 400 });
    await logSecurityEvent(ctx, {
      kind,
      severity,
      ip,
      method,
      path,
      summary,
      detail: typeof b.detail === "object" && b.detail ? (b.detail as Record<string, unknown>) : undefined,
    });
    return json({ ok: true });
  });

  /** Full Security Center dashboard feed: live score, vulnerabilities, attack log, blocked IPs, locked accounts. */
  r.get("/api/v1/provider/security", async (req, ctx) => {
    requireProvider(ctx, "provider.monitoring.view");
    const statusFilter = new URL(req.url).searchParams.get("status") ?? "open";
    const now = nowIso();

    const [posture, counts, events, blockedIps] = await Promise.all([
      evaluateSecurityPosture(ctx),
      securityOverviewCounts(ctx),
      all<{
        id: string;
        kind: SecurityEventKind;
        severity: SecuritySeverity;
        ip: string;
        method: string | null;
        path: string | null;
        target_email: string | null;
        user_id: string | null;
        tenant_id: string | null;
        summary: string;
        detail: string | null;
        hit_count: number;
        status: string;
        resolved_at: string | null;
        first_seen_at: string;
        last_seen_at: string;
        ip_currently_blocked: number;
      }>(
        ctx.db,
        `SELECT e.*,
                EXISTS(SELECT 1 FROM blocked_ips b WHERE b.ip = e.ip AND (b.expires_at IS NULL OR b.expires_at > ?1)) AS ip_currently_blocked
           FROM security_events e
          WHERE (?2 = 'all' OR e.status = ?2)
          ORDER BY
            (e.status = 'open') DESC,
            CASE e.severity WHEN 'critical' THEN 4 WHEN 'high' THEN 3 WHEN 'medium' THEN 2 ELSE 1 END DESC,
            e.last_seen_at DESC
          LIMIT 150`,
        now,
        statusFilter,
      ),
      all<{
        ip: string;
        reason: string;
        expires_at: string | null;
        blocked_by: string | null;
        hit_count: number;
        created_at: string;
      }>(
        ctx.db,
        "SELECT ip, reason, expires_at, blocked_by, hit_count, created_at FROM blocked_ips WHERE expires_at IS NULL OR expires_at > ? ORDER BY created_at DESC LIMIT 200",
        now,
      ),
    ]);

    const openVulnerabilities = posture.findings.filter((f) => f.status === "open").length;

    return json({
      score: posture.score,
      callerIp: ctx.ip,
      counts: {
        ...counts,
        openVulnerabilities,
        lockedAccounts: posture.lockedUsers.length,
      },
      findings: posture.findings,
      controls: posture.controls,
      lockedUsers: posture.lockedUsers,
      blockedIps,
      events: events.map((e) => {
        let parsedDetail: Record<string, unknown> = {};
        if (e.detail) {
          try {
            parsedDetail = JSON.parse(e.detail) as Record<string, unknown>;
          } catch {
            parsedDetail = {};
          }
        }
        const meta = EVENT_GUIDANCE[e.kind] ?? { label: e.kind, remediation: "Review request details and block IP if unauthorized." };
        return {
          ...e,
          label: (parsedDetail.label as string | undefined) ?? meta.label,
          remediation: (parsedDetail.remediation as string | undefined) ?? meta.remediation,
          detailObj: parsedDetail,
          ipCurrentlyBlocked: !!e.ip_currently_blocked,
        };
      }),
    });
  });

  /** One-click remediation actions from the Provider Security Center. */
  r.post("/api/v1/provider/security/fix", async (req, ctx) => {
    const a = requireProvider(ctx, "provider.settings.manage");
    const b = await readJson(req);
    const action = v.oneOf(b, "action", [
      "block_ip",
      "unblock_ip",
      "block_open_threat_ips",
      "resolve_event",
      "resolve_all_open",
      "unlock_user",
      "unlock_all_users",
      "revoke_user_sessions",
      "revoke_unenrolled_provider_sessions",
      "disable_bootstrap",
      "purge_stale_sessions",
      "announce_2fa_reminder",
    ] as const);
    const now = nowIso();

    if (action === "block_ip") {
      const ip = v.str(b, "ip", { min: 3, max: 64 }).trim();
      if (!VALID_IP_RE.test(ip)) throw badRequest("enter a valid IPv4 or IPv6 address");
      if (ip === ctx.ip && b.forceSelf !== true) {
        throw badRequest("that is your current IP address; blocking it would lock out your own session");
      }
      const hours = v.int(b, "durationHours", { optional: true, min: 1, max: 87600 });
      const expiresAt = hours ? new Date(Date.now() + hours * 3_600_000).toISOString() : null;
      const reason = v.str(b, "reason", { optional: true, max: 300 }) ?? "Blocked from Security Center";
      await ctx.db.batch([
        stmt(
          ctx.db,
          `INSERT INTO blocked_ips (ip, reason, expires_at, blocked_by, hit_count, created_at)
           VALUES (?, ?, ?, ?, 0, ?)
           ON CONFLICT(ip) DO UPDATE SET reason = excluded.reason, expires_at = excluded.expires_at, blocked_by = excluded.blocked_by, created_at = excluded.created_at`,
          ip,
          reason,
          expiresAt,
          a.userId,
          now,
        ),
        stmt(ctx.db, "UPDATE security_events SET status = 'blocked', resolved_at = ?, resolved_by = ? WHERE ip = ? AND status = 'open'", now, a.userId, ip),
        auditStmt(ctx, "provider.security.ip_blocked", { tenantId: null, type: "ip", id: ip, after: { reason, expiresAt } }),
      ]);
      invalidateIpBlockCache(ctx.db, ip);
      return json({ ok: true, ip, expiresAt });
    }

    if (action === "unblock_ip") {
      const ip = v.str(b, "ip", { min: 3, max: 64 }).trim();
      await ctx.db.batch([
        stmt(ctx.db, "DELETE FROM blocked_ips WHERE ip = ?", ip),
        auditStmt(ctx, "provider.security.ip_unblocked", { tenantId: null, type: "ip", id: ip }),
      ]);
      invalidateIpBlockCache(ctx.db, ip);
      return json({ ok: true, ip });
    }

    if (action === "block_open_threat_ips") {
      const dayAgo = new Date(Date.now() - 86_400_000).toISOString();
      const rows = await all<{ ip: string }>(
        ctx.db,
        "SELECT DISTINCT ip FROM security_events WHERE status = 'open' AND severity IN ('critical', 'high') AND last_seen_at > ?",
        dayAgo,
      );
      const targets = rows.map((x) => x.ip).filter((ip) => VALID_IP_RE.test(ip) && ip !== ctx.ip);
      const expiresAt = new Date(Date.now() + 24 * 3_600_000).toISOString();
      if (targets.length > 0) {
        const stmts = [];
        for (const ip of targets) {
          stmts.push(
            stmt(
              ctx.db,
              `INSERT INTO blocked_ips (ip, reason, expires_at, blocked_by, hit_count, created_at)
               VALUES (?, 'Auto-blocked active high-severity threat (24h)', ?, ?, 0, ?)
               ON CONFLICT(ip) DO UPDATE SET expires_at = excluded.expires_at, blocked_by = excluded.blocked_by`,
              ip,
              expiresAt,
              a.userId,
              now,
            ),
            stmt(ctx.db, "UPDATE security_events SET status = 'blocked', resolved_at = ?, resolved_by = ? WHERE ip = ? AND status = 'open'", now, a.userId, ip),
          );
        }
        stmts.push(auditStmt(ctx, "provider.security.bulk_ip_blocked", { tenantId: null, after: { count: targets.length, ips: targets } }));
        await ctx.db.batch(stmts);
        invalidateIpBlockCache(ctx.db);
      }
      return json({ ok: true, blockedCount: targets.length });
    }

    if (action === "resolve_event") {
      const eventId = v.str(b, "eventId", { max: 100 });
      const res = await stmt(ctx.db, "UPDATE security_events SET status = 'resolved', resolved_at = ?, resolved_by = ? WHERE id = ?", now, a.userId, eventId).run();
      if (!res.meta.changes) throw notFound("security event");
      return json({ ok: true });
    }

    if (action === "resolve_all_open") {
      const res = await stmt(ctx.db, "UPDATE security_events SET status = 'resolved', resolved_at = ?, resolved_by = ? WHERE status = 'open'", now, a.userId).run();
      await auditStmt(ctx, "provider.security.events_resolved_all", { tenantId: null, after: { count: res.meta.changes ?? 0 } }).run();
      return json({ ok: true, resolved: res.meta.changes ?? 0 });
    }

    if (action === "unlock_user") {
      const userId = v.str(b, "userId", { max: 100 });
      const u = await first<{ id: string; email: string; tenant_id: string | null }>(ctx.db, "SELECT id, email, tenant_id FROM users WHERE id = ?", userId);
      if (!u) throw notFound("user");
      await ctx.db.batch([
        stmt(ctx.db, "UPDATE users SET failed_logins = 0, locked_until = NULL WHERE id = ?", u.id),
        stmt(ctx.db, "UPDATE security_events SET status = 'resolved', resolved_at = ?, resolved_by = ? WHERE (user_id = ? OR target_email = ?) AND kind IN ('brute_force_lockout', 'totp_brute_force', 'pin_brute_force') AND status = 'open'", now, a.userId, u.id, u.email),
        auditStmt(ctx, "provider.security.user_unlocked", { tenantId: u.tenant_id, type: "user", id: u.id, after: { email: u.email } }),
      ]);
      return json({ ok: true, email: u.email });
    }

    if (action === "unlock_all_users") {
      const res = await stmt(ctx.db, "UPDATE users SET failed_logins = 0, locked_until = NULL WHERE locked_until IS NOT NULL AND locked_until > ?", now).run();
      await auditStmt(ctx, "provider.security.users_unlocked_all", { tenantId: null, after: { count: res.meta.changes ?? 0 } }).run();
      return json({ ok: true, unlocked: res.meta.changes ?? 0 });
    }

    if (action === "revoke_user_sessions") {
      const userId = v.str(b, "userId", { optional: true, max: 100 });
      const email = v.str(b, "email", { optional: true, max: 160 });
      const u = userId
        ? await first<{ id: string; email: string; tenant_id: string | null }>(ctx.db, "SELECT id, email, tenant_id FROM users WHERE id = ?", userId)
        : email
          ? await first<{ id: string; email: string; tenant_id: string | null }>(ctx.db, "SELECT id, email, tenant_id FROM users WHERE email = ?", email)
          : null;
      if (!u) throw notFound("user");
      if (u.id === a.userId) throw badRequest("cannot revoke your own active provider session here");
      const res = await stmt(ctx.db, "UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL", now, u.id).run();
      await auditStmt(ctx, "provider.security.sessions_revoked", { tenantId: u.tenant_id, type: "user", id: u.id, after: { email: u.email, revoked: res.meta.changes ?? 0 } }).run();
      return json({ ok: true, email: u.email, revoked: res.meta.changes ?? 0 });
    }

    if (action === "revoke_unenrolled_provider_sessions") {
      const res = await stmt(
        ctx.db,
        "UPDATE sessions SET revoked_at = ? WHERE revoked_at IS NULL AND user_id IN (SELECT id FROM users WHERE tenant_id IS NULL AND totp_secret_enc IS NULL AND id <> ?)",
        now,
        a.userId,
      ).run();
      await auditStmt(ctx, "provider.security.unenrolled_staff_signed_out", { tenantId: null, after: { revoked: res.meta.changes ?? 0 } }).run();
      return json({ ok: true, revoked: res.meta.changes ?? 0 });
    }

    if (action === "disable_bootstrap") {
      await ctx.db.batch([
        stmt(
          ctx.db,
          `INSERT INTO platform_settings (key, value, value_enc, iv, updated_by, updated_at)
           VALUES ('security.bootstrap_disabled', '1', NULL, NULL, ?, ?)
           ON CONFLICT(key) DO UPDATE SET value = '1', updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
          a.userId,
          now,
        ),
        auditStmt(ctx, "provider.security.bootstrap_disabled", { tenantId: null }),
      ]);
      clearSettingsCache();
      return json({ ok: true });
    }

    if (action === "purge_stale_sessions") {
      const [sRes, rRes, bRes] = await ctx.db.batch([
        stmt(ctx.db, "DELETE FROM sessions WHERE revoked_at IS NOT NULL OR expires_at < ?", now),
        stmt(ctx.db, "DELETE FROM rate_limits WHERE window_start < ?", Math.floor(Date.now() / 60_000) - 2),
        stmt(ctx.db, "DELETE FROM blocked_ips WHERE expires_at IS NOT NULL AND expires_at < ?", now),
        auditStmt(ctx, "provider.security.purged_stale_sessions", { tenantId: null }),
      ]);
      invalidateIpBlockCache(ctx.db);
      return json({
        ok: true,
        sessionsRemoved: sRes.meta.changes ?? 0,
        rateBucketsRemoved: rRes.meta.changes ?? 0,
        expiredBlocksRemoved: bRes.meta.changes ?? 0,
      });
    }

    if (action === "announce_2fa_reminder") {
      const endsAt = new Date(Date.now() + 14 * 86_400_000).toISOString();
      const id = uuid();
      await ctx.db.batch([
        stmt(
          ctx.db,
          "INSERT INTO announcements (id, title, body, tone, audience, starts_at, ends_at, created_by, created_at) VALUES (?, ?, ?, 'warning', NULL, ?, ?, ?, ?)",
          id,
          "Turn on two-factor authentication (2FA)",
          "Protect your store and sales records: open My Account and turn on 6-digit authenticator app verification.",
          now,
          endsAt,
          a.userId,
          now,
        ),
        auditStmt(ctx, "provider.security.2fa_reminder_sent", { tenantId: null, type: "announcement", id }),
      ]);
      return json({ ok: true, announcementId: id });
    }

    throw forbidden("unsupported fix action");
  });
}

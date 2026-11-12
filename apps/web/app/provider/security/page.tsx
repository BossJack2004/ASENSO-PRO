/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import { useState } from "react";
import Link from "next/link";
import { api, qs, useApi, usePolling } from "@/lib/api";
import { useMe } from "@/components/me";
import { Badge, Button, Card, Field, Input, PageHeader, Select, Skeleton, Stat, StatSkeleton, Table, useToast } from "@/components/ui";

type Severity = "critical" | "high" | "medium" | "low";

const sevTone = (s: Severity): "bad" | "warn" | "neutral" => {
  if (s === "critical" || s === "high") return "bad";
  if (s === "medium") return "warn";
  return "neutral";
};

function fmtTime(iso: string | null | undefined): string {
  if (!iso) return "–";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-PH", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export default function ProviderSecurityCenter() {
  const { can } = useMe();
  const canFix = can("provider.settings.manage");
  const toast = useToast();

  const [statusFilter, setStatusFilter] = useState<"open" | "blocked" | "resolved" | "all">("open");
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [showPassed, setShowPassed] = useState(false);

  // Manual IP block form state
  const [manualIp, setManualIp] = useState("");
  const [manualHours, setManualHours] = useState("24");
  const [manualReason, setManualReason] = useState("");

  const sec = useApi(`/provider/security${qs({ status: statusFilter })}`);
  usePolling(sec.reload, 15_000);
  const d = sec.data;

  const runFix = async (key: string, body: Record<string, unknown>, successMsg: string) => {
    setBusyKey(key);
    try {
      await api("/provider/security/fix", { body });
      toast(successMsg);
      await sec.reload();
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusyKey(null);
    }
  };

  const onManualBlock = async (e: React.FormEvent) => {
    e.preventDefault();
    const ip = manualIp.trim();
    if (!ip) return;
    const hours = manualHours === "permanent" ? undefined : Number(manualHours);
    await runFix(
      `manual-block-${ip}`,
      {
        action: "block_ip",
        ip,
        durationHours: hours,
        reason: manualReason.trim() || "Manually blocked by provider admin",
      },
      `Blocked IP ${ip}`,
    );
    setManualIp("");
    setManualReason("");
  };

  const openFindings = (d?.findings ?? []).filter((f: any) => f.status === "open");
  const passedFindings = (d?.findings ?? []).filter((f: any) => f.status === "pass");
  const scoreColor = !d ? "text-navy" : d.score >= 90 ? "text-emerald-800" : d.score >= 70 ? "text-amber-700" : "text-red-700";

  return (
    <div className="space-y-8">
      <PageHeader
        title="Security center"
        description="Live attack telemetry, vulnerability posture scanner, and one-click fixes across Web, Cloudflare API, and POS terminals."
        actions={
          <Button variant="secondary" onClick={() => sec.reload()} disabled={sec.loading}>
            {sec.loading ? "Scanning…" : "Scan now"}
          </Button>
        }
      />

      {sec.error && <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{sec.error}</p>}
      {!d && !sec.error && (
        <>
          <StatSkeleton />
          <Skeleton className="h-64" />
        </>
      )}

      {d && (
        <>
          {/* KPI Summary */}
          <div className="grid grid-cols-2 gap-3 md:gap-4 lg:grid-cols-4">
            <div className="rounded-2xl border border-stone-200/80 bg-white p-4 shadow-[0_1px_2px_rgba(2,32,95,0.04)]">
              <div className="text-[13px] text-stone-500 md:text-sm">Security score</div>
              <div className={`mt-1 text-2xl font-bold tracking-tight tabular-nums md:text-3xl ${scoreColor}`}>{d.score} / 100</div>
              <div className="mt-1 text-xs text-stone-500">
                {openFindings.length === 0 ? "All posture checks passing" : `${openFindings.length} item(s) to review`}
              </div>
            </div>
            <Stat
              label="Open threats"
              value={d.counts.security_open_events}
              note={`${d.counts.security_critical_events} high or critical`}
            />
            <Stat
              label="Blocked hits (24h)"
              value={d.counts.security_attacks_24h}
              note="Floods, brute-force & bad tokens stopped"
            />
            <Stat
              label="Active IP blocks"
              value={d.counts.security_blocked_ips}
              note={`${d.counts.lockedAccounts} account(s) in 15-min lockout`}
            />
          </div>

          {/* Vulnerabilities & Configuration Posture */}
          <Card
            title="Vulnerabilities & configuration posture"
            actions={
              <button
                type="button"
                onClick={() => setShowPassed((v) => !v)}
                className="text-sm font-medium text-emerald-800 underline"
              >
                {showPassed ? "Hide passed checks" : `Show ${passedFindings.length + (d.controls?.length ?? 0)} active protections`}
              </button>
            }
          >
            {openFindings.length === 0 ? (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-sm text-emerald-900">
                Zero open configuration vulnerabilities detected. Bootstrap is locked, provider 2FA is active, and no unblocked threat sources remain.
              </div>
            ) : (
              <ul className="divide-y divide-stone-200">
                {openFindings.map((f: any) => (
                  <li key={f.id} className="flex flex-col justify-between gap-3 py-3.5 first:pt-0 last:pb-0 md:flex-row md:items-center">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone={sevTone(f.severity)}>{String(f.severity).toUpperCase()}</Badge>
                        <span className="font-semibold text-navy">{f.title}</span>
                      </div>
                      <p className="text-sm text-stone-600">{f.description}</p>
                      {f.affectedItems?.length > 0 && (
                        <ul className="mt-1 flex flex-wrap gap-1.5">
                          {f.affectedItems.map((item: string) => (
                            <li key={item} className="rounded bg-stone-100 px-2 py-0.5 font-mono text-xs text-stone-700">
                              {item}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      {f.fixAction && canFix && (
                        <Button
                          variant={f.severity === "critical" || f.severity === "high" ? "danger" : "primary"}
                          disabled={busyKey === `finding-${f.id}`}
                          onClick={() =>
                            runFix(
                              `finding-${f.id}`,
                              { action: f.fixAction, ...(f.fixPayload ?? {}) },
                              `Applied fix: ${f.fixLabel}`,
                            )
                          }
                        >
                          {busyKey === `finding-${f.id}` ? "Fixing…" : f.fixLabel ?? "Fix now"}
                        </Button>
                      )}
                      {f.href && (
                        <Link href={f.href}>
                          <Button variant="secondary">Open settings</Button>
                        </Link>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}

            {showPassed && (
              <div className="mt-4 space-y-3 border-t border-stone-200 pt-4">
                <div className="text-xs font-semibold uppercase tracking-wide text-stone-500">Verified posture & active defenses</div>
                <div className="grid gap-2.5 md:grid-cols-2">
                  {passedFindings.map((f: any) => (
                    <div key={f.id} className="rounded-xl border border-stone-200/80 bg-stone-50/70 p-3 text-sm">
                      <div className="flex items-center gap-2 font-medium text-navy">
                        <Badge tone="good">PASS</Badge>
                        <span>{f.title}</span>
                      </div>
                      <p className="mt-1 text-xs text-stone-600">{f.description}</p>
                    </div>
                  ))}
                  {(d.controls ?? []).map((c: any) => (
                    <div key={c.id} className="rounded-xl border border-stone-200/80 bg-stone-50/70 p-3 text-sm">
                      <div className="flex items-center gap-2 font-medium text-navy">
                        <Badge tone="good">ACTIVE</Badge>
                        <span>{c.title}</span>
                      </div>
                      <p className="mt-1 text-xs text-stone-600">{c.detail}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </Card>

          {/* Locked Accounts Quick Unlock (shown whenever accounts are locked) */}
          {d.lockedUsers?.length > 0 && (
            <Card
              title={`Locked-out accounts (${d.lockedUsers.length})`}
              actions={
                canFix && (
                  <Button
                    variant="secondary"
                    disabled={busyKey === "unlock-all"}
                    onClick={() => runFix("unlock-all", { action: "unlock_all_users" }, "Unlocked all accounts")}
                  >
                    Unlock all
                  </Button>
                )
              }
            >
              <Table
                rows={d.lockedUsers}
                columns={[
                  {
                    key: "full_name",
                    header: "Account",
                    render: (u) => (
                      <div>
                        <div className="font-medium text-navy">{u.full_name}</div>
                        <div className="text-xs text-stone-500">{u.email}</div>
                      </div>
                    ),
                  },
                  {
                    key: "tenant_id",
                    header: "Scope",
                    render: (u) => <Badge tone={u.tenant_id ? "neutral" : "bad"}>{u.tenant_id ? "Business user" : "Provider admin"}</Badge>,
                  },
                  {
                    key: "locked_until",
                    header: "Locked until",
                    render: (u) => <span className="text-xs">{fmtTime(u.locked_until)}</span>,
                  },
                  {
                    key: "act",
                    header: "",
                    align: "right",
                    render: (u) =>
                      canFix && (
                        <div className="flex justify-end gap-2">
                          <Button
                            variant="primary"
                            disabled={busyKey === `unlock-${u.id}`}
                            onClick={() => runFix(`unlock-${u.id}`, { action: "unlock_user", userId: u.id }, `Unlocked ${u.email}`)}
                          >
                            Unlock now
                          </Button>
                          <Button
                            variant="secondary"
                            disabled={busyKey === `revoke-${u.id}`}
                            onClick={() => runFix(`revoke-${u.id}`, { action: "revoke_user_sessions", userId: u.id }, `Signed out ${u.email}`)}
                          >
                            Revoke sessions
                          </Button>
                        </div>
                      ),
                  },
                ]}
              />
            </Card>
          )}

          {/* Live Attack & Threat Feed */}
          <Card
            title="Attack & threat log"
            actions={
              <div className="flex flex-wrap items-center gap-2">
                {(["open", "blocked", "resolved", "all"] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setStatusFilter(tab)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold capitalize transition ${
                      statusFilter === tab ? "bg-navy text-white" : "bg-stone-100 text-stone-700 hover:bg-stone-200"
                    }`}
                  >
                    {tab}
                  </button>
                ))}
                {canFix && d.counts.security_open_events > 0 && (
                  <Button
                    variant="secondary"
                    disabled={busyKey === "resolve-all"}
                    onClick={() => runFix("resolve-all", { action: "resolve_all_open" }, "Marked all open incidents as resolved")}
                  >
                    Resolve all open
                  </Button>
                )}
              </div>
            }
          >
            {d.events.length === 0 ? (
              <p className="py-4 text-sm text-stone-500">
                No {statusFilter === "all" ? "" : statusFilter} security events recorded. Simulated or real attacks (DDoS rate-limit floods, wrong passwords/2FA, forged JWTs, CSRF blocks, bad webhooks, disguised uploads) appear here automatically.
              </p>
            ) : (
              <ul className="divide-y divide-stone-200">
                {d.events.map((ev: any) => {
                  const isSelfIp = ev.ip && ev.ip === d.callerIp;
                  const isExpanded = expandedId === ev.id;
                  return (
                    <li key={ev.id} className="space-y-2.5 py-4 first:pt-0 last:pb-0">
                      <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-start">
                        <div className="space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge tone={sevTone(ev.severity)}>{String(ev.severity).toUpperCase()}</Badge>
                            <Badge tone={ev.status === "open" ? "warn" : ev.status === "blocked" ? "bad" : "good"}>
                              {ev.status}
                            </Badge>
                            <span className="font-semibold text-navy">{ev.label}</span>
                            <span className="rounded bg-stone-100 px-2 py-0.5 text-xs font-semibold tabular-nums text-stone-700">
                              {ev.hit_count} hit{ev.hit_count === 1 ? "" : "s"}
                            </span>
                          </div>

                          <p className="text-sm text-stone-800">{ev.summary}</p>

                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-stone-500">
                            <span>
                              IP: <code className="rounded bg-stone-100 px-1.5 py-0.5 font-mono text-stone-800">{ev.ip}</code>
                              {isSelfIp && <span className="ml-1 font-medium text-amber-700">(your current IP)</span>}
                              {ev.ipCurrentlyBlocked && <span className="ml-1 font-semibold text-red-700">(blocked)</span>}
                            </span>
                            {(ev.method || ev.path) && (
                              <span>
                                Endpoint: <code className="font-mono text-stone-700">{ev.method ?? ""} {ev.path ?? ""}</code>
                              </span>
                            )}
                            {ev.target_email && (
                              <span>
                                Target: <code className="font-mono text-stone-700">{ev.target_email}</code>
                              </span>
                            )}
                            <span>Last seen: {fmtTime(ev.last_seen_at)}</span>
                          </div>

                          <p className="text-xs text-emerald-900">
                            <span className="font-semibold">How to fix:</span> {ev.remediation}
                          </p>

                          <button
                            type="button"
                            onClick={() => setExpandedId(isExpanded ? null : ev.id)}
                            className="text-xs font-medium text-stone-500 underline hover:text-navy"
                          >
                            {isExpanded ? "Hide technical payload" : "View technical details"}
                          </button>

                          {isExpanded && (
                            <pre className="mt-2 overflow-x-auto rounded-xl bg-stone-900 p-3 text-xs text-stone-100">
                              {JSON.stringify(
                                {
                                  eventId: ev.id,
                                  kind: ev.kind,
                                  severity: ev.severity,
                                  ip: ev.ip,
                                  method: ev.method,
                                  path: ev.path,
                                  targetEmail: ev.target_email,
                                  userId: ev.user_id,
                                  tenantId: ev.tenant_id,
                                  firstSeenAt: ev.first_seen_at,
                                  lastSeenAt: ev.last_seen_at,
                                  hitCount: ev.hit_count,
                                  details: ev.detailObj,
                                },
                                null,
                                2,
                              )}
                            </pre>
                          )}
                        </div>

                        {/* One-Click Remediation Buttons */}
                        {canFix && (
                          <div className="flex shrink-0 flex-wrap items-center gap-2">
                            {ev.ip && ev.ip !== "unknown" && !ev.ipCurrentlyBlocked && !isSelfIp && (
                              <>
                                <Button
                                  variant="danger"
                                  disabled={busyKey === `block24-${ev.id}`}
                                  onClick={() =>
                                    runFix(
                                      `block24-${ev.id}`,
                                      {
                                        action: "block_ip",
                                        ip: ev.ip,
                                        durationHours: 24,
                                        reason: `${ev.label} (${ev.path ?? "API"})`,
                                      },
                                      `Blocked IP ${ev.ip} for 24 hours`,
                                    )
                                  }
                                >
                                  Block IP (24h)
                                </Button>
                                <Button
                                  variant="secondary"
                                  disabled={busyKey === `blockperm-${ev.id}`}
                                  onClick={() =>
                                    runFix(
                                      `blockperm-${ev.id}`,
                                      {
                                        action: "block_ip",
                                        ip: ev.ip,
                                        reason: `Permanent block: ${ev.label}`,
                                      },
                                      `Permanently blocked IP ${ev.ip}`,
                                    )
                                  }
                                >
                                  Block forever
                                </Button>
                              </>
                            )}

                            {ev.ipCurrentlyBlocked && (
                              <Button
                                variant="secondary"
                                disabled={busyKey === `unblock-${ev.id}`}
                                onClick={() =>
                                  runFix(`unblock-${ev.id}`, { action: "unblock_ip", ip: ev.ip }, `Unblocked IP ${ev.ip}`)
                                }
                              >
                                Unblock IP
                              </Button>
                            )}

                            {ev.user_id && ["brute_force_lockout", "totp_brute_force", "pin_brute_force"].includes(ev.kind) && (
                              <Button
                                variant="primary"
                                disabled={busyKey === `unlock-ev-${ev.id}`}
                                onClick={() =>
                                  runFix(
                                    `unlock-ev-${ev.id}`,
                                    { action: "unlock_user", userId: ev.user_id },
                                    "Unlocked user account",
                                  )
                                }
                              >
                                Unlock account
                              </Button>
                            )}

                            {(ev.user_id || ev.target_email) && (
                              <Button
                                variant="secondary"
                                disabled={busyKey === `revoke-ev-${ev.id}`}
                                onClick={() =>
                                  runFix(
                                    `revoke-ev-${ev.id}`,
                                    {
                                      action: "revoke_user_sessions",
                                      ...(ev.user_id ? { userId: ev.user_id } : { email: ev.target_email }),
                                    },
                                    "Revoked active user sessions",
                                  )
                                }
                              >
                                Revoke sessions
                              </Button>
                            )}

                            {ev.status === "open" && (
                              <Button
                                variant="ghost"
                                disabled={busyKey === `resolve-${ev.id}`}
                                onClick={() =>
                                  runFix(`resolve-${ev.id}`, { action: "resolve_event", eventId: ev.id }, "Incident marked resolved")
                                }
                              >
                                Resolve
                              </Button>
                            )}
                          </div>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>

          {/* Active IP Blocklist & Manual Block Control */}
          <Card title="IP blocklist (instant 403 at API edge)">
            {canFix && (
              <form onSubmit={onManualBlock} className="mb-5 grid gap-3 rounded-xl bg-stone-50 p-3.5 md:grid-cols-4 md:items-end">
                <Field label="IP address">
                  <Input
                    placeholder="e.g. 203.0.113.45"
                    value={manualIp}
                    onChange={(e) => setManualIp(e.target.value)}
                    required
                  />
                </Field>
                <Field label="Duration">
                  <Select value={manualHours} onChange={(e) => setManualHours(e.target.value)}>
                    <option value="1">1 hour</option>
                    <option value="24">24 hours</option>
                    <option value="168">7 days</option>
                    <option value="permanent">Permanent</option>
                  </Select>
                </Field>
                <Field label="Reason">
                  <Input
                    placeholder="Repeated login flood"
                    value={manualReason}
                    onChange={(e) => setManualReason(e.target.value)}
                  />
                </Field>
                <Button type="submit" variant="danger" disabled={!manualIp.trim() || busyKey?.startsWith("manual-block-")}>
                  Block IP address
                </Button>
              </form>
            )}

            <Table
              rows={d.blockedIps}
              empty="No IP addresses are currently blocked."
              columns={[
                {
                  key: "ip",
                  header: "Blocked IP",
                  render: (r) => <code className="rounded bg-red-50 px-2 py-0.5 font-mono text-xs font-semibold text-red-800">{r.ip}</code>,
                },
                { key: "reason", header: "Reason" },
                {
                  key: "hit_count",
                  header: "Blocked hits",
                  align: "right",
                  render: (r) => <span className="tabular-nums font-medium">{r.hit_count}</span>,
                },
                {
                  key: "expires_at",
                  header: "Expires",
                  render: (r) =>
                    r.expires_at ? (
                      <span className="text-xs">{fmtTime(r.expires_at)}</span>
                    ) : (
                      <Badge tone="bad">Permanent</Badge>
                    ),
                },
                {
                  key: "act",
                  header: "",
                  align: "right",
                  render: (r) =>
                    canFix && (
                      <Button
                        variant="secondary"
                        disabled={busyKey === `unblock-tbl-${r.ip}`}
                        onClick={() => runFix(`unblock-tbl-${r.ip}`, { action: "unblock_ip", ip: r.ip }, `Unblocked ${r.ip}`)}
                      >
                        Unblock
                      </Button>
                    ),
                },
              ]}
            />
          </Card>
        </>
      )}
    </div>
  );
}


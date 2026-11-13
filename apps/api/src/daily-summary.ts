/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

// Morning email to owners who switched it on: yesterday's sales (Manila day),
// how customers paid, and the best sellers. Runs with the 09:00 Manila cron.

import { all, first } from "./db.js";
import type { Ctx } from "./context.js";
import { sendEmail } from "./email.js";

const peso = (c: number) => `₱${(c / 100).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const LABELS: Record<string, string> = { cash: "Cash", gcash: "GCash", maya: "Maya", card: "Card", bank_transfer: "Bank transfer", credit: "Palista (utang)", deposit: "Deposit paid" };

/** Start and end (UTC ISO) of the Manila calendar day before `now`, and a short label for it. */
export function manilaYesterday(now: Date): { from: string; to: string; label: string } {
  const manila = new Date(now.getTime() + 8 * 3_600_000);
  const todayStartUtc = Date.UTC(manila.getUTCFullYear(), manila.getUTCMonth(), manila.getUTCDate()) - 8 * 3_600_000;
  const from = new Date(todayStartUtc - 86_400_000);
  const label = new Date(from.getTime() + 8 * 3_600_000).toLocaleDateString("en-PH", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
  return { from: from.toISOString(), to: new Date(todayStartUtc).toISOString(), label };
}

export async function sendDailySummaries(ctx: Ctx, now = new Date()): Promise<number> {
  const { from, to, label } = manilaYesterday(now);
  const owners = await all<{ tenant_id: string; name: string; owner_name: string; email: string }>(ctx.db, "SELECT tenant_id, name, owner_name, email FROM businesses WHERE daily_summary_email = 1");
  let sent = 0;
  for (const b of owners) {
    const range = [b.tenant_id, from, to] as const;
    const tot = await first<{ n: number | null; total: number; voids: number | null }>(
      ctx.db,
      `SELECT SUM(CASE WHEN status <> 'voided' THEN 1 ELSE 0 END) AS n,
              COALESCE(SUM(CASE WHEN status <> 'voided' THEN total ELSE 0 END), 0) AS total,
              SUM(CASE WHEN status = 'voided' THEN 1 ELSE 0 END) AS voids
         FROM sales WHERE tenant_id = ? AND local_created_at >= ? AND local_created_at < ?`,
      ...range,
    );
    const n = tot?.n ?? 0;
    if (!n) continue; // no email on days the store was closed
    const pays = await all<{ method: string; amount: number }>(
      ctx.db,
      `SELECT p.method, SUM(p.amount) AS amount FROM sale_payments p JOIN sales s ON s.id = p.sale_id
        WHERE s.tenant_id = ? AND s.status <> 'voided' AND s.local_created_at >= ? AND s.local_created_at < ?
        GROUP BY p.method ORDER BY amount DESC`,
      ...range,
    );
    const top = await all<{ name: string; qty: number; amount: number }>(
      ctx.db,
      `SELECT i.name, SUM(i.quantity) AS qty, SUM(i.net) AS amount FROM sale_items i JOIN sales s ON s.id = i.sale_id
        WHERE s.tenant_id = ? AND s.status <> 'voided' AND s.local_created_at >= ? AND s.local_created_at < ?
        GROUP BY i.name ORDER BY amount DESC LIMIT 5`,
      ...range,
    );
    const st = await sendEmail(ctx, {
      to: b.email,
      toName: b.owner_name,
      tenantId: b.tenant_id,
      template: "daily_summary",
      dedupeKey: `daily_summary:${b.tenant_id}:${from.slice(0, 10)}`,
      data: {
        name: b.owner_name.split(" ")[0],
        business: b.name,
        day: label,
        sales: peso(tot!.total),
        count: n,
        average: peso(Math.round(tot!.total / n)),
        voids: tot?.voids ?? 0,
        payments: pays.map((x) => ({ label: LABELS[x.method] ?? x.method, amount: peso(x.amount) })),
        top: top.map((x) => ({ name: x.name, qty: Number.isInteger(x.qty) ? String(x.qty) : x.qty.toFixed(2), amount: peso(x.amount) })),
      },
    });
    if (st === "sent") sent++;
  }
  return sent;
}

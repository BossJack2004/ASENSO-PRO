"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { useMe } from "./me";
import { Select } from "./ui";
import { TrialBanner } from "@/components/onboarding";

interface NavItem {
  href: string;
  label: string;
  /** Shown when the user has any of these. Empty = everyone. */
  any?: string[];
  /** Shown only when one of these industry modules is on. */
  module?: string[];
}

const BUSINESS_NAV: { group: string; items: NavItem[] }[] = [
  { group: "", items: [{ href: "/", label: "Overview", any: ["reports.branch"] }] },
  {
    group: "Selling",
    items: [
      { href: "/pos", label: "Web POS", any: ["pos.sell"] },
      { href: "/sales", label: "Sales", any: ["sales.view.all", "sales.view.branch", "sales.view.own"] },
      { href: "/tables", label: "Tables", any: ["tables.serve"], module: ["tables"] },
      { href: "/kitchen", label: "Kitchen screen", any: ["kitchen.view"], module: ["kitchen_tickets", "order_queue", "tables"] },
      { href: "/appointments", label: "Appointments", any: ["appointments.manage"], module: ["appointments"] },
      { href: "/rooms", label: "Rooms", any: ["stays.manage"], module: ["rooms"] },
      { href: "/orders", label: "Delivery orders", any: ["integrations.orders"] },
      { href: "/shifts", label: "Shifts", any: ["shifts.approve"] },
      { href: "/customers", label: "Customers", any: ["customers.manage"] },
    ],
  },
  {
    group: "Stock",
    items: [
      { href: "/products", label: "Products", any: ["products.manage"] },
      { href: "/inventory", label: "Inventory", any: ["inventory.view"] },
      { href: "/batches", label: "Batches & expiry", any: ["inventory.view"], module: ["batches", "expiry"] },
      { href: "/purchases", label: "Suppliers & purchases", any: ["purchases.manage", "suppliers.manage"] },
    ],
  },
  {
    group: "Money",
    items: [
      { href: "/reports", label: "Reports", any: ["reports.branch"] },
      { href: "/readings", label: "X / Z readings", any: ["readings.x"] },
      { href: "/expenses", label: "Expenses", any: ["expenses.manage"] },
    ],
  },
  {
    group: "Business",
    items: [
      { href: "/staff", label: "Staff & roles", any: ["employees.manage"] },
      { href: "/branches", label: "Branches & terminals", any: ["branches.manage", "devices.manage"] },
      { href: "/integrations", label: "GrabFood & foodpanda", any: ["integrations.manage"] },
      { href: "/subscription", label: "Subscription", any: ["subscriptions.manage"] },
      { href: "/settings", label: "Business settings", any: ["business.manage"] },
      { href: "/audit", label: "Audit log", any: ["audit.view"] },
      { href: "/downloads", label: "Download center" },
      { href: "/support", label: "Support" },
      { href: "/account", label: "My account" },
    ],
  },
];

const PROVIDER_NAV: { group: string; items: NavItem[] }[] = [
  {
    group: "",
    items: [
      { href: "/provider", label: "Overview", any: ["provider.monitoring.view"] },
      { href: "/provider/businesses", label: "Businesses", any: ["provider.businesses.view"] },
      { href: "/provider/licenses", label: "Licenses", any: ["provider.licenses.manage"] },
      { href: "/provider/plans", label: "Plans", any: ["provider.plans.manage"] },
      { href: "/provider/devices", label: "Devices", any: ["provider.devices.manage"] },
      { href: "/provider/monitoring", label: "Integrations & sync", any: ["provider.monitoring.view"] },
      { href: "/provider/support", label: "Support tickets", any: ["provider.support.manage"] },
      { href: "/provider/admin", label: "Staff & app versions", any: ["provider.staff.manage", "provider.versions.manage"] },
      { href: "/provider/audit", label: "Audit log", any: ["provider.audit.view"] },
      { href: "/account", label: "My account" },
    ],
  },
];

export function Shell({ children, area }: { children: ReactNode; area: "business" | "provider" }) {
  const { me, branches, branchId, setBranchId, isProvider, modules } = useMe();
  const path = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);

  // Send each kind of user to their own area.
  useEffect(() => {
    if (!me) return;
    if (area === "business" && isProvider && path !== "/account") router.replace("/provider");
    if (area === "provider" && !isProvider) router.replace("/");
  }, [me, isProvider, area, path, router]);

  if (!me) return <div className="p-8 text-sm text-stone-500">Loading…</div>;

  const nav = (isProvider ? PROVIDER_NAV : BUSINESS_NAV)
    .map((g) => ({ ...g, items: g.items.filter((i) => (!i.any || i.any.some((p) => me.permissions.includes(p))) && (!i.module || i.module.some((m) => modules.includes(m)))) }))
    .filter((g) => g.items.length);

  const logout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    window.location.href = "/login";
  };

  const role = isProvider ? "Precodes admin" : me.isOwner ? "Owner" : me.permissions.includes("reports.branch") ? "Manager" : "Cashier";
  const initials = me.user.full_name.split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();

  return (
    <div className="flex min-h-screen text-stone-900">
      {open && <div className="fixed inset-0 z-30 bg-black/40 md:hidden" onClick={() => setOpen(false)} />}
      <aside className={`${open ? "flex" : "hidden"} fixed inset-y-0 left-0 z-40 w-64 flex-col overflow-y-auto bg-navy text-white md:static md:flex`}>
        <div className="flex items-center gap-3 px-5 pb-5 pt-6">
          <img src="/mark-192.png" alt="" width={40} height={40} className="h-10 w-10" />
          <div>
          <div className="text-xl font-extrabold tracking-tight">Asenso<span className="text-accent">Pro</span></div>
          <div className="text-xs text-white/60">{isProvider ? "Precodes IT Solutions console" : "by Precodes IT Solutions"}</div>
          </div>
        </div>
        <nav className="flex-1 space-y-5 px-3 pb-6">
          {nav.map((g) => (
            <div key={g.group}>
              {g.group && <div className="px-2 pb-1 text-xs text-white/45">{g.group}</div>}
              {g.items.map((i) => {
                const active = i.href === "/" || i.href === "/provider" ? path === i.href : path.startsWith(i.href);
                return (
                  <Link key={i.href} href={i.href} onClick={() => setOpen(false)} className={`block rounded-lg px-3 py-2 text-[15px] ${active ? "bg-white font-semibold text-navy" : "text-white/80 hover:bg-white/10 hover:text-white"}`}>
                    {i.label}
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>
        <div className="flex items-center gap-3 border-t border-white/10 px-5 py-4">
          <span className="grid h-9 w-9 place-items-center rounded-full bg-accent text-sm font-bold text-navy">{initials}</span>
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-semibold">{me.user.full_name}</div>
            <div className="text-xs text-white/60">{role}</div>
          </div>
          <button onClick={logout} className="text-xs text-white/70 hover:text-white">Sign out</button>
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-3 border-b border-stone-200 bg-white px-4 py-3 md:px-6">
          <button className="rounded-md border border-stone-300 px-2 py-1 md:hidden" onClick={() => setOpen(!open)} aria-label="Open menu">
            Menu
          </button>
          {!isProvider && branches.length > 1 && (
            <div className="w-56">
              <Select value={branchId ?? ""} onChange={(e) => setBranchId(e.target.value || null)} aria-label="Branch">
                <option value="">All branches</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </Select>
            </div>
          )}
          {!isProvider && branches.length === 1 && <span className="text-sm font-medium text-stone-700">{branches[0].name}</span>}
          {isProvider && <span className="text-sm font-medium text-stone-700">All AsensoPro businesses</span>}
          <div className="ml-auto text-sm text-stone-500">{me.user.email}</div>
        </header>
        {area === "provider" && !me.user.has_2fa && (
          <div className="bg-amber-100 px-6 py-2 text-sm text-amber-900">
            Provider tools stay locked until you turn on two-factor authentication in <Link href="/account" className="underline">My account</Link>.
          </div>
        )}
        <main className="mx-auto w-full max-w-7xl flex-1 p-4 md:p-8">{area === "business" && <TrialBanner />}{children}</main>
      </div>
    </div>
  );
}

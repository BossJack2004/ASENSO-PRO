/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import type { CategoryProfile } from "@precodes/core";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Icon, type IconName } from "./icons";
import { useMe } from "./me";
import { Select } from "./ui";
import { TrialBanner } from "@/components/onboarding";
import { ChangePassword } from "@/components/change-password";
import { Announcements } from "@/components/announcements";

interface NavItem {
  href: string;
  label: string;
  /** Shown when the user has any of these. Empty = everyone. */
  any?: string[];
  /** Shown only when one of these industry modules is on. */
  module?: string[];
  /** Optional visibility predicate for category-specific workspaces (e.g. solo freelancers). */
  show?: boolean;
}

function buildBusinessNav(profile: CategoryProfile, modules: string[]): { group: string; items: NavItem[] }[] {
  const n = profile.nav;
  const isFreelance = profile.archetype === "freelance";
  const usesStock = !isFreelance || ["barcode", "batches", "expiry", "transfers", "purchasing"].some((m) => modules.includes(m));
  const usesPurchasing = !isFreelance || modules.includes("purchasing");
  const usesScanner = !isFreelance || ["barcode", "job_orders", "memberships", "container_deposits"].some((m) => modules.includes(m) && (!isFreelance || m === "barcode"));
  return [
    {
      group: "",
      items: [
        { href: "/", label: "Overview", any: ["reports.branch"] },
        { href: "/me", label: "My work", show: !isFreelance || modules.includes("staff_hr") },
      ],
    },
    {
      group: n.sellingGroup,
      items: [
        { href: "/pos", label: n.pos, any: ["pos.sell"] },
        { href: "/sales", label: n.sales, any: ["sales.view.all", "sales.view.branch", "sales.view.own"] },
        { href: "/quotations", label: n.quotations, any: ["pos.sell"], module: ["quotations"] },
        { href: "/job-orders", label: n.jobOrders, any: ["pos.sell"], module: ["job_orders"] },
        { href: "/members", label: n.members, any: ["pos.sell"], module: ["memberships"] },
        { href: "/events", label: n.events, any: ["pos.sell"], module: ["event_bookings"] },
        { href: "/appointments", label: n.appointments, any: ["appointments.manage"], module: ["appointments"] },
        { href: "/menu-orders", label: n.menuOrders, any: ["pos.sell"], module: ["digital_menu"] },
        { href: "/tables", label: n.tables, any: ["tables.serve"], module: ["tables"] },
        { href: "/kitchen", label: n.kitchen, any: ["kitchen.view"], module: ["kitchen_tickets", "order_queue", "tables"] },
        { href: "/deposits", label: n.deposits, any: ["pos.sell"], module: ["container_deposits"] },
        { href: "/scan", label: "Scan a code", any: ["pos.sell"], show: usesScanner },
        { href: "/rooms", label: n.rooms, any: ["stays.manage"], module: ["rooms"] },
        { href: "/orders", label: "Delivery orders", any: ["integrations.orders"], module: ["delivery_platforms"] },
        { href: "/shifts", label: "Shifts", any: ["shifts.approve"], show: profile.usesCashDrawer },
        { href: "/customers", label: n.customers, any: ["customers.manage"] },
        { href: "/palista", label: n.credit, any: ["customers.manage"], module: ["credit"] },
      ],
    },
    {
      group: n.catalogGroup,
      items: [
        { href: "/products", label: n.products, any: ["products.manage"] },
        { href: "/menu-qr", label: n.menuQr, any: ["products.manage"], module: ["digital_menu"] },
        { href: "/prices", label: n.dailyPrices, any: ["products.manage"], module: ["daily_prices"] },
        { href: "/inventory", label: n.inventory, any: ["inventory.view"], show: usesStock },
        { href: "/batches", label: n.batches, any: ["inventory.view"], module: ["batches", "expiry"] },
        { href: "/purchases", label: n.purchases, any: ["purchases.manage", "suppliers.manage"], show: usesPurchasing },
      ],
    },
    {
      group: n.moneyGroup,
      items: [
        { href: "/reports", label: n.reports, any: ["reports.branch"] },
        { href: "/exports", label: "Download data", any: ["reports.branch", "products.view", "inventory.view", "customers.manage", "people.manage", "payroll.manage"] },
        { href: "/readings", label: "X / Z readings", any: ["readings.x"], show: profile.usesCashDrawer },
        { href: "/expenses", label: n.expenses, any: ["expenses.manage"], module: ["expenses"] },
        { href: "/tax", label: n.taxes, any: ["reports.financial"], module: ["taxes"] },
        { href: "/price-calculator", label: n.priceCalculator, any: ["products.manage", "reports.financial"], module: ["price_calculator"] },
      ],
    },
    {
      group: "People",
      items: [
        { href: "/people", label: "Team", any: ["people.manage"], module: ["staff_hr"] },
        { href: "/people/schedule", label: "Schedules", any: ["people.manage"], module: ["staff_hr"] },
        { href: "/people/attendance", label: "Attendance & DTR", any: ["people.manage"], module: ["staff_hr"] },
        { href: "/people/leave", label: "Leave & holidays", any: ["people.manage"], module: ["staff_hr"] },
        { href: "/people/payroll", label: "Payroll", any: ["payroll.manage"], module: ["payroll"] },
      ],
    },
    {
      group: n.businessGroup,
      items: [
        { href: "/staff", label: n.staff, any: ["employees.manage"] },
        { href: "/branches", label: n.branches, any: ["branches.manage", "devices.manage"] },
        { href: "/connect", label: "Connect a device", any: ["devices.manage"] },
        { href: "/integrations", label: "GrabFood & foodpanda", any: ["integrations.manage"], module: ["delivery_platforms"] },
        { href: "/subscription", label: "Subscription", any: ["subscriptions.manage"] },
        { href: "/features", label: "Features", any: ["business.manage"] },
        { href: "/settings", label: n.settings, any: ["business.manage"] },
        { href: "/audit", label: "Audit log", any: ["audit.view"] },
        { href: "/downloads", label: "Download center" },
        { href: "/support", label: "Support" },
        { href: "/account", label: "My account" },
      ],
    },
  ];
}

const PROVIDER_NAV: { group: string; items: NavItem[] }[] = [
  {
    group: "",
    items: [
      { href: "/provider", label: "Overview", any: ["provider.monitoring.view"] },
      { href: "/provider/security", label: "Security center", any: ["provider.monitoring.view"] },
      { href: "/provider/businesses", label: "Businesses", any: ["provider.businesses.view"] },
      { href: "/provider/trials", label: "Trials to follow up", any: ["provider.businesses.view"] },
      { href: "/provider/revenue", label: "Revenue", any: ["provider.licenses.manage"] },
      { href: "/provider/compliance", label: "PTU and tax service", any: ["provider.businesses.view"] },
      { href: "/provider/licenses", label: "Licenses", any: ["provider.licenses.manage"] },
      { href: "/provider/plans", label: "Plans", any: ["provider.plans.manage"] },
      { href: "/provider/devices", label: "Devices", any: ["provider.devices.manage"] },
      { href: "/provider/monitoring", label: "Integrations & sync", any: ["provider.monitoring.view"] },
      { href: "/provider/support", label: "Support tickets", any: ["provider.support.manage"] },
      { href: "/provider/demo-requests", label: "Demo requests", any: ["provider.businesses.view"] },
      { href: "/provider/announcements", label: "Announcements", any: ["provider.businesses.manage"] },
      { href: "/provider/usage", label: "Usage and alerts", any: ["provider.monitoring.view"] },
      { href: "/provider/payments", label: "Payments", any: ["provider.licenses.manage"] },
      { href: "/provider/admin", label: "Staff & app versions", any: ["provider.staff.manage", "provider.versions.manage"] },
      { href: "/provider/settings", label: "Settings & API keys", any: ["provider.settings.manage"] },
      { href: "/provider/audit", label: "Audit log", any: ["provider.audit.view"] },
      { href: "/account", label: "My account" },
    ],
  },
];

function buildMobileTabs(profile: CategoryProfile): { href: string; label: string; icon: IconName }[] {
  const t = profile.posTabs;
  if (profile.archetype === "freelance") {
    return [
      { href: "/", label: "Home", icon: "home" },
      { href: "/pos", label: t.sell ?? "Invoice", icon: "cart" },
      { href: "/quotations", label: t.quotes ?? "Proposals", icon: "receipt" },
      { href: "/job-orders", label: t.jobs ?? "Projects", icon: "box" },
      { href: "/sales", label: t.sales ?? "Invoices", icon: "receipt" },
      { href: "/tax", label: "BIR Tax", icon: "chart" },
    ];
  }
  return [
    { href: "/", label: "Home", icon: "home" },
    { href: "/pos", label: t.sell ?? "Sell", icon: "cart" },
    { href: "/sales", label: t.sales ?? "Sales", icon: "receipt" },
    { href: "/me", label: t.my_work ?? "My work", icon: "clock" },
    { href: "/tables", label: t.tables ?? "Tables", icon: "table" },
    { href: "/appointments", label: t.bookings ?? "Bookings", icon: "calendar" },
    { href: "/rooms", label: t.rooms ?? "Rooms", icon: "bed" },
    { href: "/products", label: t.products ?? "Products", icon: "box" },
    { href: "/reports", label: t.reports ?? "Reports", icon: "chart" },
    { href: "/provider", label: "Home", icon: "home" },
    { href: "/provider/businesses", label: "Businesses", icon: "store" },
    { href: "/provider/licenses", label: "Licenses", icon: "key" },
    { href: "/provider/support", label: "Support", icon: "chat" },
  ];
}

export function Shell({ children, area }: { children: ReactNode; area: "business" | "provider" }) {
  const { me, branches, branchId, setBranchId, isProvider, modules, brand, businessName, profile } = useMe();
  const path = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);

  // Send each kind of user to their own area.
  useEffect(() => {
    if (!me) return;
    if (area === "business" && isProvider && path !== "/account") router.replace("/provider");
    if (area === "provider" && !isProvider) router.replace("/");
  }, [me, isProvider, area, path, router]);
  useEffect(() => setOpen(false), [path]);

  // White label: Tailwind 4 colors are CSS variables, so a business's own
  // colors from the Business Builder recolor the whole dashboard.
  useEffect(() => {
    const root = document.documentElement.style;
    const p = !isProvider ? brand.primary : undefined;
    const a = !isProvider ? brand.accent : undefined;
    const set = (k: string, v?: string) => (v ? root.setProperty(k, v) : root.removeProperty(k));
    set("--color-navy", p);
    set("--color-emerald-800", p);
    set("--color-emerald-900", p);
    set("--color-accent", a);
    set("--color-emerald-700", a);
    if (!isProvider && brand.displayName) document.title = brand.displayName;
  }, [brand, isProvider]);

  if (!me)
    return (
      <div className="min-h-screen md:flex" aria-busy="true" aria-label="Loading">
        <div className="hidden w-64 bg-navy md:block" />
        <div className="flex-1 space-y-4 p-5 md:p-8">
          <div className="ap-skeleton h-8 w-56" />
          <div className="ap-skeleton h-4 w-80 max-w-full" />
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <div key={i} className="ap-skeleton h-28" />)}</div>
          <div className="ap-skeleton h-64" />
        </div>
      </div>
    );

  const nav = (isProvider ? PROVIDER_NAV : buildBusinessNav(profile, modules))
    .map((g) => ({
      ...g,
      items: g.items.filter(
        (i) =>
          i.show !== false &&
          (!i.any || i.any.some((p) => me.permissions.includes(p))) &&
          (!i.module || i.module.some((m) => modules.includes(m))),
      ),
    }))
    .filter((g) => g.items.length);
  const allowed = new Set(nav.flatMap((g) => g.items.map((i) => i.href)));
  const tabs = buildMobileTabs(profile).filter((t) => allowed.has(t.href)).slice(0, 4);
  const hrefs = nav.flatMap((g) => g.items.map((i) => i.href));
  // The longest matching link wins, so /people/schedule does not also light up /people.
  const best = hrefs.filter((h) => path === h || (h !== "/" && h !== "/provider" && path.startsWith(h + "/"))).sort((a, b) => b.length - a.length)[0];
  const isActive = (href: string) => href === best;
  const current = nav.flatMap((g) => g.items).find((i) => isActive(i.href))?.label ?? "AsensoPro";

  const logout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    // The middleware sends staff back to their business login page.
    window.location.href = "/";
  };

  const role = isProvider ? "Precodes admin" : me.isOwner ? (profile.archetype === "freelance" ? "Freelancer" : "Owner") : me.permissions.includes("reports.branch") ? "Manager" : "Cashier";
  const initials = me.user.full_name.split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();

  const whiteLabel = !isProvider && (brand.displayName || brand.logo);
  const brandBlock = whiteLabel ? (
    <div className="flex items-center gap-3">
      <img src={brand.logo || "/mark-192.png"} alt="" width={40} height={40} className="h-10 w-10 rounded-lg bg-white object-contain p-0.5" />
      <div className="min-w-0">
        <div className="truncate text-lg font-extrabold tracking-tight">{brand.displayName || businessName}</div>
        <div className="text-xs text-white/60">Powered by AsensoPro</div>
      </div>
    </div>
  ) : (
    <div className="flex items-center gap-3">
      <img src="/mark-192.png" alt="" width={40} height={40} className="h-10 w-10" />
      <div>
        <div className="text-xl font-extrabold tracking-tight">Asenso<span className="text-accent">Pro</span></div>
        <div className="text-xs text-white/60">{isProvider ? "Precodes IT Solutions console" : "by Precodes IT Solutions"}</div>
      </div>
    </div>
  );

  const branchPicker = !isProvider && branches.length > 1 && (
    <Select value={branchId ?? ""} onChange={(e) => setBranchId(e.target.value || null)} aria-label="Branch">
      <option value="">All branches</option>
      {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
    </Select>
  );

  return (
    <div className="min-h-screen text-stone-900 md:flex">
      {/* Navigation: full-screen sheet on phones (More), fixed sidebar from md up */}
      {open && <div className="fixed inset-0 z-40 bg-navy/50 backdrop-blur-sm md:hidden" onClick={() => setOpen(false)} />}
      <aside className={`${open ? "translate-x-0" : "-translate-x-full"} fixed inset-y-0 left-0 z-50 flex w-[86%] max-w-xs flex-col overflow-y-auto bg-navy text-white transition-transform duration-200 md:sticky md:top-0 md:h-screen md:w-64 md:max-w-none md:translate-x-0`}>
        <div className="px-5 pb-5 pt-[max(1.5rem,env(safe-area-inset-top))]">{brandBlock}</div>
        {branchPicker && <div className="px-4 pb-4 md:hidden">{branchPicker}</div>}
        <nav className="flex-1 space-y-5 px-3 pb-6">
          {nav.map((g) => (
            <div key={g.group}>
              {g.group && <div className="px-3 pb-1 text-xs text-white/45">{g.group}</div>}
              {g.items.map((i) => (
                <Link key={i.href} href={i.href} className={`block rounded-xl px-3 py-2.5 text-[15px] md:py-2 ${isActive(i.href) ? "bg-white font-semibold text-navy" : "text-white/80 hover:bg-white/10 hover:text-white"}`}>
                  {i.label}
                </Link>
              ))}
            </div>
          ))}
        </nav>
        <div className="flex items-center gap-3 border-t border-white/10 px-5 py-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-accent text-sm font-bold text-navy">{initials}</span>
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-semibold">{me.user.full_name}</div>
            <div className="text-xs text-white/60">{role}</div>
          </div>
          <button onClick={logout} className="rounded-lg px-2 py-1 text-xs text-white/70 hover:bg-white/10 hover:text-white">Sign out</button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Phone top bar */}
        <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-stone-200/70 bg-white/85 px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] backdrop-blur-md md:hidden">
          <img src={(!isProvider && brand.logo) || "/mark-192.png"} alt="" width={32} height={32} className="h-8 w-8 rounded-md object-contain" />
          <div className="min-w-0 flex-1">
            <div className="truncate text-[17px] font-bold text-navy">{current}</div>
            <div className="truncate text-xs text-stone-500">{isProvider ? "All businesses" : branchId ? branches.find((b) => b.id === branchId)?.name : branches.length === 1 ? branches[0].name : "All branches"}</div>
          </div>
          <span className="grid h-9 w-9 place-items-center rounded-full bg-accent text-sm font-bold text-navy" aria-label={`${me.user.full_name}, ${role}`}>{initials}</span>
        </header>
        {/* Desktop top bar */}
        <header className="sticky top-0 z-30 hidden items-center gap-3 border-b border-stone-200/70 bg-white/85 px-8 py-3 backdrop-blur-md md:flex">
          {branchPicker && <div className="w-56">{branchPicker}</div>}
          {!isProvider && branches.length === 1 && <span className="text-sm font-medium text-stone-700">{branches[0].name}</span>}
          {isProvider && <span className="text-sm font-medium text-stone-700">All AsensoPro businesses</span>}
          <div className="ml-auto text-sm text-stone-500">{me.user.email}</div>
        </header>
        {area === "provider" && !me.user.has_2fa && (
          <div className="bg-amber-100 px-4 py-2 text-sm text-amber-900 md:px-8">
            Provider tools stay locked until you turn on two-factor authentication in <Link href="/account" className="underline">My account</Link>.
          </div>
        )}
        <main key={path} className="ap-page mx-auto w-full max-w-7xl flex-1 px-4 pb-28 pt-5 md:p-8">{area === "business" && <><TrialBanner /><Announcements /></>}{me?.mustChangePassword ? <div className="mx-auto max-w-md"><ChangePassword first onDone={() => window.location.reload()} /></div> : children}</main>
      </div>

      {/* Phone bottom tab bar */}
      <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-stone-200/70 bg-white/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden" aria-label="Main">
        {tabs.map((t) => (
          <Link key={t.href} href={t.href} className={`flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium ${isActive(t.href) ? "text-navy" : "text-stone-500"}`}>
            <span className={`grid h-8 w-12 place-items-center rounded-full ${isActive(t.href) ? "bg-emerald-100" : ""}`}><Icon name={t.icon} /></span>
            {t.label}
          </Link>
        ))}
        {Array.from({ length: 4 - tabs.length }).map((_, i) => <span key={i} />)}
        <button onClick={() => setOpen(true)} className="flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium text-stone-500" aria-label="More pages">
          <span className="grid h-8 w-12 place-items-center rounded-full"><Icon name="menu" /></span>
          More
        </button>
      </nav>
    </div>
  );
}

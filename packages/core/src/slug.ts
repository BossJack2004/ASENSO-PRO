/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

/**
 * The business name in a staff login link: app.asensopro.com/<slug>/login.
 * Lowercase letters, numbers and single hyphens, 3 to 40 characters.
 */

/** Words that are pages of the app itself, so no business can take them. */
export const RESERVED_SLUGS: ReadonlySet<string> = new Set([
  "account", "admin", "api", "app", "appointments", "audit", "batches", "billing", "branches", "customers", "dashboard", "downloads",
  "expenses", "forgot", "help", "integrations", "inventory", "kitchen", "login", "logout", "me", "orders", "people", "pos",
  "precodes", "asensopro", "pricing", "price-calculator", "tax", "insights", "products", "provider", "purchases", "readings", "register", "reports", "reset", "rooms",
  "sales", "settings", "shifts", "signup", "staff", "static", "subscription", "support", "tables", "www", "_next",
]);

const SLUG = /^[a-z0-9](?:[a-z0-9]|-(?=[a-z0-9])){2,39}$/;

export function slugProblem(s: string): string | null {
  if (s.length < 3 || s.length > 40) return "use 3 to 40 characters";
  if (!SLUG.test(s)) return "use lowercase letters, numbers and single hyphens, starting and ending with a letter or number";
  if (RESERVED_SLUGS.has(s)) return "that name is used by AsensoPro itself; pick another";
  return null;
}

/** "Lola Itang's Lugawan" → "lola-itangs-lugawan". */
export function slugify(name: string): string {
  let s = name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/g, "");
  if (s.length < 3) s = `${s || "shop"}-ph`.slice(0, 40);
  if (RESERVED_SLUGS.has(s)) s = `${s}-shop`;
  return s;
}

/**
 * Text on the brand color has to stay readable. Returns the contrast ratio
 * of white text on a hex color (WCAG). 4.5 and up is fine for normal text.
 */
export function contrastOnWhiteText(hex: string): number {
  const ch = (i: number) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const l = 0.2126 * ch(1) + 0.7152 * ch(3) + 0.0722 * ch(5);
  return 1.05 / (l + 0.05);
}

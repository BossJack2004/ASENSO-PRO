/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

// Every business type must get a working screen for every module it is given,
// on the web dashboard and on the tablet, with its own words filled in.

import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { INDUSTRIES, MODULES, categoryProfile, starterCatalog } from "@precodes/core";

const here = dirname(fileURLToPath(import.meta.url));
const web = join(here, "..");
const shell = readFileSync(join(web, "components", "shell.tsx"), "utf8");
const tablet = readFileSync(join(web, "..", "pos", "lib", "ui", "screens", "home_shell.dart"), "utf8");
const tabletIndustries = readFileSync(join(web, "..", "pos", "lib", "core", "industries.dart"), "utf8");

/** Web nav items that are switched on by a module: href -> modules. */
const webGated = new Map<string, string[]>();
for (const m of shell.matchAll(/href: "([^"]+)"[^}\n]*module: \[([^\]]+)\]/g)) {
  webGated.set(m[1], [...m[2].matchAll(/"([a-z_]+)"/g)].map((x) => x[1]));
}
/** Tablet tabs that are switched on by a module. */
const tabletGated: string[][] = [...tablet.matchAll(/_Dest\('([a-z_]+)'[^\n]*\[((?:'[a-z_]+',?\s*)+)\]\),/g)].map((m) =>
  [...m[2].matchAll(/'([a-z_]+)'/g)].map((x) => x[1]),
);

const pageExists = (href: string) => existsSync(join(web, "app", "(business)", ...href.split("/").filter(Boolean), "page.tsx"));

test("every nav link on the business dashboard has a page", () => {
  for (const m of shell.matchAll(/\{ href: "(\/[^"]*)", label:/g)) {
    const href = m[1];
    if (href.startsWith("/provider")) continue;
    const ok = href === "/" ? existsSync(join(web, "app", "(business)", "page.tsx")) : pageExists(href) || existsSync(join(web, "app", ...href.split("/").filter(Boolean), "page.tsx"));
    assert.ok(ok, `nav link ${href} has no page`);
  }
});

test("each module a business type gets shows up on the web and on the tablet", () => {
  const webModules = new Set([...webGated.values()].flat());
  const tabletModules = new Set(tabletGated.flat());
  for (const ind of INDUSTRIES) {
    for (const mod of ind.modules) {
      const def = MODULES.find((d) => d.id === mod);
      if (webModules.has(mod) || [...webGated.values()].some((v) => v.includes(mod))) {
        const hrefs = [...webGated].filter(([, v]) => v.includes(mod)).map(([h]) => h);
        for (const h of hrefs) assert.ok(pageExists(h), `${ind.id}: module ${mod} links to ${h}, which has no page`);
      }
      if (def?.tab) {
        assert.ok(tabletModules.has(mod), `${ind.id}: module ${mod} should add the tablet tab "${def.tab}" but no tab shows for it`);
      }
    }
  }
});

test("every business type has its own words for every menu and term", () => {
  for (const ind of INDUSTRIES) {
    const p = categoryProfile(ind.id, ind.base);
    for (const [k, v] of Object.entries(p.nav)) assert.ok(typeof v === "string" && v.trim(), `${ind.id}: nav.${k} is empty`);
    for (const [k, v] of Object.entries(p.terms)) assert.ok(typeof v === "string" && v.trim(), `${ind.id}: terms.${k} is empty`);
  }
});

test("the tablet app knows every business type the web offers, with the same modules", () => {
  const dartList = (a: string[]) => `[${a.map((x) => `'${x}'`).join(", ")}]`;
  for (const ind of INDUSTRIES) {
    const line = tabletIndustries.split("\n").find((l) => l.includes(`Industry('${ind.id}'`));
    assert.ok(line, `tablet is missing business type ${ind.id}`);
    assert.ok(line.includes(dartList(ind.modules)), `tablet modules for ${ind.id} are out of date; run npx tsx scripts/gen-industries-dart.ts`);
  }
});

test("the tablet has the same starter items as the web", () => {
  const starters = readFileSync(join(web, "..", "pos", "lib", "core", "starters.dart"), "utf8");
  for (const ind of INDUSTRIES) {
    for (const it of starterCatalog(ind.id, ind.base)) {
      assert.ok(starters.includes(`, ${it.price}, ${it.service ? "true" : "false"})`), `tablet starters out of date for ${ind.id} (${it.name}); run npx tsx scripts/gen-industries-dart.ts`);
    }
  }
});

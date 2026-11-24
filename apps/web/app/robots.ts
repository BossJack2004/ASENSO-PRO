/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

import type { MetadataRoute } from "next";

/** The signed-in app (asensopro.online/login and the pages after it). Search engines may see sign-up and downloads only. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: ["/register", "/downloads"], disallow: "/" }],
    sitemap: "https://asensopro.online/sitemap.xml",
  };
}

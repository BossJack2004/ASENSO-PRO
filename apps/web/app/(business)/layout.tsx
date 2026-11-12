/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

"use client";

import type { ReactNode } from "react";
import { MeProvider } from "@/components/me";
import { Shell } from "@/components/shell";

export default function BusinessLayout({ children }: { children: ReactNode }) {
  return (
    <MeProvider>
      <Shell area="business">{children}</Shell>
    </MeProvider>
  );
}

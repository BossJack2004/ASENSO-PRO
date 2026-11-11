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

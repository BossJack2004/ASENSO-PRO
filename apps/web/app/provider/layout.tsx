"use client";

import type { ReactNode } from "react";
import { MeProvider } from "@/components/me";
import { Shell } from "@/components/shell";

export default function ProviderLayout({ children }: { children: ReactNode }) {
  return (
    <MeProvider>
      <Shell area="provider">{children}</Shell>
    </MeProvider>
  );
}

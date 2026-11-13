/*
 * AsensoPro — Point of Sale & Business Management Platform
 * Built and owned by Precodes IT Solutions
 * Owner & Author: Jack Daniel Pineda | Contact: 09150652600
 * Copyright (c) 2026 Precodes IT Solutions. All Rights Reserved.
 * Proprietary & Confidential — See LICENSE in repository root.
 */

import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Bricolage_Grotesque } from "next/font/google";
import { ToastProvider } from "@/components/ui";
import "./globals.css";

const brand = Bricolage_Grotesque({ subsets: ["latin"], variable: "--font-brand", display: "swap" });

export const metadata: Metadata = {
  title: "AsensoPro — by Precodes IT Solutions",
  description: "Point of sale and business management by Precodes IT Solutions",
  applicationName: "AsensoPro",
  authors: [{ name: "Precodes IT Solutions" }],
  publisher: "Precodes IT Solutions",
  metadataBase: new URL("https://app.asensopro.com"),
  // Dashboards, receipts, passes and menu links are private. Only sign-up and downloads opt back in.
  robots: { index: false, follow: false },
  icons: { icon: "/mark-192.png", apple: "/mark-192.png" },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={brand.variable}>
      <body>
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}

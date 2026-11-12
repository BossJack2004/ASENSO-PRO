import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Bricolage_Grotesque } from "next/font/google";
import { ToastProvider } from "@/components/ui";
import "./globals.css";

const brand = Bricolage_Grotesque({ subsets: ["latin"], variable: "--font-brand", display: "swap" });

export const metadata: Metadata = {
  title: "AsensoPro — by Precodes IT Solutions",
  description: "Point of sale and business management by Precodes IT Solutions (Jack Daniel Pineda · 09150652600)",
  applicationName: "AsensoPro",
  authors: [{ name: "Jack Daniel Pineda — Precodes IT Solutions" }],
  creator: "Jack Daniel Pineda (09150652600)",
  publisher: "Precodes IT Solutions",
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

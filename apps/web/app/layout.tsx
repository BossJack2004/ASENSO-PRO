import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Bricolage_Grotesque } from "next/font/google";
import { ToastProvider } from "@/components/ui";
import "./globals.css";

const brand = Bricolage_Grotesque({ subsets: ["latin"], variable: "--font-brand", display: "swap" });

export const metadata: Metadata = { title: "AsensoPro", description: "Point of sale and business management by Precodes IT Solutions", applicationName: "AsensoPro", authors: [{ name: "Precodes IT Solutions" }] };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={brand.variable}>
      <body>
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}

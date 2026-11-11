import type { Metadata } from "next";
import type { ReactNode } from "react";
import { ToastProvider } from "@/components/ui";
import "./globals.css";

export const metadata: Metadata = { title: "AsensoPro", description: "Point of sale and business management by Precodes IT Solutions", applicationName: "AsensoPro", authors: [{ name: "Precodes IT Solutions" }] };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}

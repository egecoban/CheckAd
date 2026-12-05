import { Suspense } from "react";
import type { Metadata } from "next";
import { Figtree, Geist_Mono } from "next/font/google";
import { AppShell } from "@/components/AppShell";
import "./globals.css";

const figtree = Figtree({
  variable: "--font-figtree",
  subsets: ["latin", "latin-ext"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin", "latin-ext"],
});

export const metadata: Metadata = {
  title: { default: "CheckAd", template: "%s · CheckAd" },
  description: "Influencer içerikleri için yayın öncesi reklam mevzuatı kontrolü",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="tr" className={`${figtree.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="min-h-full">
        {/* AppShell reads the pathname: on dynamic routes (/campaigns/[id], /i/[handle]) that is only known at request time. */}
        <Suspense fallback={null}>
          <AppShell>{children}</AppShell>
        </Suspense>
      </body>
    </html>
  );
}
